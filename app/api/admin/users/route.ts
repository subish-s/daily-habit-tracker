import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import User from '@/lib/models/User';
import Habit from '@/lib/models/Habit';
import DailyLog from '@/lib/models/DailyLog';
import { requireAdmin, requireCsrfCheck } from '@/lib/admin-middleware';
import { writeAuditLogFromRequest } from '@/lib/audit-log';
import { AUDIT_ACTIONS } from '@/lib/audit-log-constants';
import { escapeRegex, maskEmail, maskUsername, resolveUserPhone } from '@/lib/pii';
import { maskPhoneNumber } from '@/lib/security';
import mongoose from 'mongoose';

const ALLOWED_SORT_FIELDS = new Set(['createdAt', 'lastLogin', 'isActive', 'loginAttempts']);

export async function GET(request: NextRequest) {
  try {
    await connectDB();
    requireAdmin(request);

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20));
    const search = (searchParams.get('search') || '').trim().slice(0, 100);
    const status = searchParams.get('status') || 'all'; // all, active, inactive
    const rawSortBy = searchParams.get('sortBy') || 'createdAt';
    const sortBy = ALLOWED_SORT_FIELDS.has(rawSortBy) ? rawSortBy : 'createdAt';
    const sortOrder = searchParams.get('sortOrder') || 'desc';

    const conditions: Record<string, unknown>[] = [];
    
    // Search filter (regex-escaped to prevent ReDoS / NoSQL injection)
    if (search) {
      const safePattern = escapeRegex(search);
      conditions.push({
        $or: [
          { email: { $regex: safePattern, $options: 'i' } },
          { username: { $regex: safePattern, $options: 'i' } },
        ],
      });
    }
    
    // Status filter
    const now = new Date();
    if (status === 'active') {
      conditions.push({ isActive: { $ne: false } });
      conditions.push({ $or: [{ lockUntil: null }, { lockUntil: { $lte: now } }] });
    } else if (status === 'inactive' || status === 'suspended') {
      conditions.push({ isActive: false });
    } else if (status === 'rate_limited' || status === 'locked') {
      conditions.push({ lockUntil: { $gt: now } });
    }

    const query: Record<string, unknown> = conditions.length > 0 ? { $and: conditions } : {};

    const skip = (page - 1) * limit;
    const sortOptions: any = {};
    sortOptions[sortBy] = sortOrder === 'asc' ? 1 : -1;

    const [users, total, activeCount, inactiveCount, rateLimitedCount] = await Promise.all([
      User.find(query)
        .select('email username createdAt timeZone whatsappNumber whatsappNumberEncrypted whatsappAutomation whatsappVerified pollSchedule weeklyReportSchedule isActive lastLogin lockUntil loginAttempts')
        .sort(sortOptions)
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(query),
      User.countDocuments({ isActive: { $ne: false }, $or: [{ lockUntil: null }, { lockUntil: { $lte: now } }] }),
      User.countDocuments({ isActive: false }),
      User.countDocuments({ lockUntil: { $gt: now } }),
    ]);

    type UserLean = { 
      _id: mongoose.Types.ObjectId; 
      email: string; 
      username?: string; 
      createdAt: Date; 
      timeZone: string; 
      whatsappNumber?: string; 
      whatsappAutomation?: boolean;
      whatsappVerified?: boolean;
      isActive: boolean;
      lastLogin?: Date;
      lockUntil?: Date | null;
      loginAttempts?: number;
      pollSchedule?: {
        enabled: boolean;
        time: string;
        frequency: string;
        customDays: number[];
      };
      weeklyReportSchedule?: {
        enabled: boolean;
        day: number;
        time: string;
      };
    };
    const typedUsers = users as unknown as UserLean[];

    const userObjectIds = typedUsers.map((u) => new mongoose.Types.ObjectId(u._id));

    // Batched aggregations replace 4*N per-user queries with 2 constant queries
    const [habitCountsAgg, logStatsAgg] = userObjectIds.length > 0
      ? await Promise.all([
          Habit.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
            { $match: { userId: { $in: userObjectIds } } },
            { $group: { _id: '$userId', count: { $sum: 1 } } },
          ]),
          DailyLog.aggregate<{
            _id: mongoose.Types.ObjectId;
            logCount: number;
            completedLogs: number;
            lastActivity: string | null;
          }>([
            { $match: { userId: { $in: userObjectIds } } },
            {
              $group: {
                _id: '$userId',
                logCount: { $sum: 1 },
                completedLogs: { $sum: { $cond: ['$completed', 1, 0] } },
                lastActivity: { $max: '$date' },
              },
            },
          ]),
        ])
      : [[], []];

    const habitCountByUser = new Map<string, number>();
    for (const row of habitCountsAgg) {
      habitCountByUser.set(row._id.toString(), row.count);
    }
    const logStatsByUser = new Map<string, { logCount: number; completedLogs: number; lastActivity: string | null }>();
    for (const row of logStatsAgg) {
      logStatsByUser.set(row._id.toString(), {
        logCount: row.logCount,
        completedLogs: row.completedLogs,
        lastActivity: row.lastActivity || null,
      });
    }

    const usersWithStats = typedUsers.map((user) => {
      const uid = user._id.toString();
      const habitCount = habitCountByUser.get(uid) || 0;
      const logAgg = logStatsByUser.get(uid) || { logCount: 0, completedLogs: 0, lastActivity: null };
      const { logCount, completedLogs, lastActivity } = logAgg;

      const phone = resolveUserPhone(user as any);
      const isRateLimited = Boolean(user.lockUntil && new Date(user.lockUntil) > now);
      const lockRemainingMinutes = isRateLimited && user.lockUntil
        ? Math.ceil((new Date(user.lockUntil).getTime() - now.getTime()) / 60000)
        : 0;

      return {
        id: uid,
        email: maskEmail(user.email),
        username: user.username ? maskUsername(user.username) : 'N/A',
        createdAt: user.createdAt,
        lastLogin: user.lastLogin,
        isActive: user.isActive !== false,
        isRateLimited,
        lockRemainingMinutes,
        lockUntil: user.lockUntil ? new Date(user.lockUntil).toISOString() : null,
        loginAttempts: user.loginAttempts || 0,
        timeZone: user.timeZone,
        whatsappNumber: phone ? maskPhoneNumber(phone) : null,
        whatsappAutomation: user.whatsappAutomation,
        whatsappVerified: user.whatsappVerified,
        pollSchedule: user.pollSchedule || { enabled: true, time: '08:00', frequency: 'daily', customDays: [] },
        weeklyReportSchedule: user.weeklyReportSchedule || { enabled: true, day: 0, time: '09:00' },
        stats: {
          habitCount,
          logCount,
          completedLogs,
          completionRate: logCount > 0 ? ((completedLogs / logCount) * 100).toFixed(1) : '0',
          lastActivity,
        },
      };
    });

    return NextResponse.json({
      users: usersWithStats,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      counts: {
        all: activeCount + inactiveCount,
        active: activeCount,
        inactive: inactiveCount,
        rateLimited: rateLimitedCount,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    if (message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    console.error('Admin fetch users error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch users' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await connectDB();
    const admin = requireAdmin(request);
    try {
      requireCsrfCheck(request);
    } catch (csrfErr: unknown) {
      const msg = csrfErr instanceof Error ? csrfErr.message : 'CSRF validation failed';
      return NextResponse.json({ error: msg }, { status: 403 });
    }

    // Enforce RBAC: Viewers and Editors cannot mutate users
    if (!['super_admin', 'admin', 'manager'].includes(admin.role)) {
      return NextResponse.json(
        { error: 'Forbidden: Insufficient privileges to mutate users' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { userIds, action, confirmation } = body;

    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return NextResponse.json({ error: 'User IDs required' }, { status: 400 });
    }
    if (userIds.length > 100 || !userIds.every((id: unknown) => typeof id === 'string' && mongoose.isValidObjectId(id))) {
      return NextResponse.json({ error: 'Invalid user IDs' }, { status: 400 });
    }

    let updateData: any = {};
    let actionDescription = '';

    if (action === 'activate' || action === 'unsuspend' || action === 'unlock') {
      updateData = { isActive: true, lockUntil: null, loginAttempts: 0 };
      actionDescription = action === 'unlock' ? 'unlocked from rate limit' : 'activated';
    } else if (action === 'deactivate' || action === 'suspend') {
      updateData = { isActive: false };
      actionDescription = 'suspended';
    } else if (action === 'delete') {
      // Destructive safeguard: Only super_admin and admin can delete users
      if (!['super_admin', 'admin'].includes(admin.role)) {
        return NextResponse.json(
          { error: 'Forbidden: Only administrators can permanently delete user accounts' },
          { status: 403 }
        );
      }

      // Secondary confirmation safeguard
      if (confirmation !== 'DELETE' && confirmation !== 'CONFIRM_BULK_DELETE') {
        return NextResponse.json(
          {
            error:
              'Secondary confirmation failed. Type "CONFIRM_BULK_DELETE" to confirm permanent deletion.',
          },
          { status: 400 }
        );
      }

      // Delete users and all their data
      for (const userId of userIds) {
        const objectId = new mongoose.Types.ObjectId(userId);
        await Promise.all([
          Habit.deleteMany({ userId: objectId }),
          DailyLog.deleteMany({ userId: objectId }),
          User.deleteOne({ _id: objectId }),
        ]);
      }
      
      void writeAuditLogFromRequest(request, {
        adminId: admin.adminId,
        targetResourceId: userIds.join(','),
        action: AUDIT_ACTIONS.BULK_DELETE_USERS,
        category: 'user_management',
        details: `Deleted ${userIds.length} users with secondary confirmation safeguard verified.`,
        metadata: { count: userIds.length, userIds },
        success: true,
      });

      return NextResponse.json({ 
        success: true, 
        message: `${userIds.length} users deleted` 
      });
    } else {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    const result = await User.updateMany(
      { _id: { $in: userIds.map((id: string) => new mongoose.Types.ObjectId(id)) } },
      { $set: updateData }
    );

    void writeAuditLogFromRequest(request, {
      adminId: admin.adminId,
      action: action === 'activate' ? AUDIT_ACTIONS.BULK_ACTIVATE_USERS : AUDIT_ACTIONS.BULK_DEACTIVATE_USERS,
      category: 'user_management',
      details: `${actionDescription} ${result.modifiedCount} users`,
      success: true,
    });

    return NextResponse.json({ 
      success: true, 
      message: `${result.modifiedCount} users ${actionDescription}`,
      modifiedCount: result.modifiedCount,
    });
  } catch (error: any) {
    if (error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json(
      { error: error.message || 'Failed to update users' },
      { status: 500 }
    );
  }
}
