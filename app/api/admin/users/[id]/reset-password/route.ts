import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import User from '@/lib/models/User';
import { requireAdminWithRole, requireCsrfCheck } from '@/lib/admin-middleware';
import { hashPassword } from '@/lib/auth';
import { maskEmail, maskUsername } from '@/lib/pii';
import { isStrongPassword } from '@/lib/security';
import { writeAuditLogFromRequest } from '@/lib/audit-log';
import { AUDIT_CATEGORY } from '@/lib/audit-log-constants';
import mongoose from 'mongoose';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const auth = requireAdminWithRole(request, ['super_admin', 'admin']);
    try {
      requireCsrfCheck(request);
    } catch (csrfErr: unknown) {
      const msg = csrfErr instanceof Error ? csrfErr.message : 'CSRF validation failed';
      return NextResponse.json({ error: msg }, { status: 403 });
    }

    const { id: userId } = await params;
    if (!mongoose.isValidObjectId(userId)) {
      return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }
    const userIdObj = new mongoose.Types.ObjectId(userId);
    const { newPassword } = await request.json();

    if (typeof newPassword !== 'string' || !isStrongPassword(newPassword)) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters with uppercase, lowercase, and a number' },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(newPassword);

    const user = await User.findByIdAndUpdate(
      userIdObj,
      { passwordHash, lockUntil: null, loginAttempts: 0 },
      { returnDocument: 'after' }
    );

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const masked = maskEmail(user.email);
    void writeAuditLogFromRequest(request, {
      adminId: auth.adminId,
      targetResourceId: user._id.toString(),
      userId: user._id,
      action: 'admin_user_password_reset',
      category: AUDIT_CATEGORY.USER_MANAGEMENT,
      details: `Administrator reset password for user ${masked}.`,
      metadata: { targetEmail: masked },
      success: true,
    });

    return NextResponse.json({
      success: true,
      message: `Password reset successfully for ${masked}`,
      user: {
        id: user._id.toString(),
        email: masked,
        username: user.username ? maskUsername(user.username) : 'N/A',
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    if (message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (message.startsWith('Forbidden')) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    console.error('Reset password error:', error);
    return NextResponse.json(
      { error: 'Failed to reset password' },
      { status: 500 }
    );
  }
}
