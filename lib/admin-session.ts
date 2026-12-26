import connectDB from '@/lib/mongodb';
import Admin from '@/lib/models/Admin';
import WhatsAppSession from '@/lib/models/WhatsAppSession';

let cachedSessionId: string | null = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 30_000;

/**
 * Resolve WhatsApp admin session ID strictly from MongoDB.
 * Never reads hardcoded IDs or .env admin identifiers.
 */
export async function resolveAdminSessionId(): Promise<string> {
  const now = Date.now();
  if (cachedSessionId && now < cacheExpiry) return cachedSessionId;

  await connectDB();

  const adminUser = await Admin.findOne({
    role: { $in: ['super_admin', 'admin'] },
    isActive: { $ne: false },
  })
    .sort({ role: -1, createdAt: 1 })
    .select('_id')
    .lean();
  const adminUserId = (adminUser as { _id?: { toString(): string } } | null)?._id?.toString();

  if (adminUserId) {
    const linked = await WhatsAppSession.findOne({
      $or: [{ adminIdString: adminUserId }, { adminId: adminUserId }],
      status: 'connected',
    })
      .select('ADMIN_SESSION_ID adminIdString')
      .lean();

    const sid = linked?.ADMIN_SESSION_ID || linked?.adminIdString;
    if (sid) {
      cachedSessionId = sid;
      cacheExpiry = now + CACHE_TTL_MS;
      return sid;
    }
  }

  const connected = await WhatsAppSession.findOne({ status: 'connected' })
    .sort({ lastConnectedAt: -1 })
    .select('ADMIN_SESSION_ID adminIdString adminId')
    .lean();

  if (connected) {
    const sid =
      connected.ADMIN_SESSION_ID ||
      connected.adminIdString ||
      (connected.adminId as { toString(): string } | undefined)?.toString();
    if (sid) {
      cachedSessionId = sid;
      cacheExpiry = now + CACHE_TTL_MS;
      return sid;
    }
  }

  throw new Error(
    'No connected WhatsApp admin session found in database. Connect WhatsApp from the admin dashboard.'
  );
}

/** Sync getter for hot paths — returns cached DB session ID only (never falls back to .env or hardcoded IDs). */
export function getAdminSessionIdSync(): string {
  if (cachedSessionId) return cachedSessionId;
  console.warn('[Admin Session] Session ID not cached — call resolveAdminSessionId() first');
  return '';
}

export function clearAdminSessionCache(): void {
  cachedSessionId = null;
  cacheExpiry = 0;
}
