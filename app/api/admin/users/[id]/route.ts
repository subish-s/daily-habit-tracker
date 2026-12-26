import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import User from '@/lib/models/User';
import Habit from '@/lib/models/Habit';
import DailyLog from '@/lib/models/DailyLog';
import Admin from '@/lib/models/Admin';
import { requireAdmin, requireAdminWithRole, requireCsrfCheck } from '@/lib/admin-middleware';
import { verifyAdminPassword } from '@/lib/admin-auth';
import { writeAuditLogFromRequest } from '@/lib/audit-log';
import { AUDIT_ACTIONS, AUDIT_CATEGORY } from '@/lib/audit-log-constants';
import { maskEmail, maskUsername, resolveUserPhone } from '@/lib/pii';
import { maskPhoneNumber } from '@/lib/security';
import mongoose from 'mongoose';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    requireAdmin(request);

    const { id: userId } = await params;
    if (!mongoose.isValidObjectId(userId)) {
      return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }
    const userIdObj = new mongoose.Types.ObjectId(userId);

    // Get user details
    const user = await User.findById(userIdObj)
      .select('email username createdAt timeZone notificationPreferences whatsappNumber whatsappNumberEncrypted whatsappAutomation whatsappVerified pollSchedule weeklyReportSchedule isActive lockUntil loginAttempts lastLogin')
      .lean();

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    type UserLean = {
      _id: mongoose.Types.ObjectId;
      email: string;
      username?: string;
      createdAt: Date;
      timeZone: string;
      notificationPreferences: any;
      whatsappNumber?: string;
      whatsappAutomation?: boolean;
      whatsappVerified?: boolean;
      isActive?: boolean;
      lockUntil?: Date | null;
      loginAttempts?: number;
      lastLogin?: Date | null;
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
    const typedUser = user as unknown as UserLean;

    // Get user habits
    const habits = await Habit.find({ userId: userIdObj })
      .select('name category type steps order createdAt hidden')
      .sort({ order: 1, createdAt: 1 })
      .lean();

    type HabitLean = { _id: mongoose.Types.ObjectId; name: string; category: string; type: string; steps: any[]; order: number; createdAt: Date; hidden: boolean };
    const typedHabits = habits as unknown as HabitLean[];

    // Get daily logs with completion stats
    const logs = await DailyLog.find({ userId: userIdObj })
      .sort({ date: -1 })
      .limit(100)
      .lean();

    type LogLean = { _id: mongoose.Types.ObjectId; habitId: mongoose.Types.ObjectId; date: string; completed: boolean; stepIndex: number | null; completedAt: Date | null };
    const typedLogs = logs as unknown as LogLean[];

    // Calculate statistics
    const totalLogs = await DailyLog.countDocuments({ userId: userIdObj });
    const completedLogs = await DailyLog.countDocuments({ userId: userIdObj, completed: true });
    const completionRate = totalLogs > 0 ? (completedLogs / totalLogs) * 100 : 0;

    // Get streaks in a single batched query (replaces per-habit N+1 query loop)
    const habitStreaks: Record<string, { current: number; longest: number }> = {};
    const allStreakLogs = await DailyLog.find({ userId: userIdObj })
      .select('habitId date completed')
      .sort({ habitId: 1, date: -1 })
      .lean() as unknown as Array<{ habitId: mongoose.Types.ObjectId; date: string; completed: boolean }>;

    const logsByHabit = new Map<string, Array<{ date: string; completed: boolean }>>();
    for (const row of allStreakLogs) {
      const hid = row.habitId.toString();
      if (!logsByHabit.has(hid)) logsByHabit.set(hid, []);
      logsByHabit.get(hid)!.push({ date: row.date, completed: row.completed });
    }

    const today = new Date().toISOString().split('T')[0];
    for (const habit of typedHabits) {
      const hid = habit._id.toString();
      const typedHabitLogs = logsByHabit.get(hid) || [];

      let currentStreak = 0;
      let longestStreak = 0;
      let tempStreak = 0;

      for (let i = 0; i < typedHabitLogs.length; i++) {
        const log = typedHabitLogs[i];
        if (log.completed) {
          if (i === 0 && log.date === today) {
            currentStreak = 1;
            tempStreak = 1;
          } else if (i > 0) {
            const prevDate = new Date(typedHabitLogs[i - 1].date);
            const currDate = new Date(log.date);
            const diffDays = Math.floor((prevDate.getTime() - currDate.getTime()) / (1000 * 60 * 60 * 24));

            if (diffDays === 1) {
              tempStreak++;
              if (i === 0) currentStreak = tempStreak;
            } else {
              longestStreak = Math.max(longestStreak, tempStreak);
              tempStreak = 1;
            }
          }
        } else {
          longestStreak = Math.max(longestStreak, tempStreak);
          tempStreak = 0;
        }
      }
      longestStreak = Math.max(longestStreak, tempStreak);

      habitStreaks[hid] = {
        current: currentStreak,
        longest: longestStreak,
      };
    }

    // Get activity by date
    const activityByDate = await DailyLog.aggregate<{ _id: string; total: number; completed: number }>([
      { $match: { userId: userIdObj } },
      {
        $group: {
          _id: '$date',
          total: { $sum: 1 },
          completed: { $sum: { $cond: ['$completed', 1, 0] } },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 30 },
    ]);

    const phone = resolveUserPhone(typedUser as any);
    const isRateLimited = Boolean(typedUser.lockUntil && new Date(typedUser.lockUntil) > new Date());
    const lockRemainingMinutes = isRateLimited && typedUser.lockUntil
      ? Math.ceil((new Date(typedUser.lockUntil).getTime() - Date.now()) / 60000)
      : 0;

    return NextResponse.json({
      user: {
        id: typedUser._id.toString(),
        email: maskEmail(typedUser.email),
        username: typedUser.username ? maskUsername(typedUser.username) : 'N/A',
        createdAt: typedUser.createdAt,
        timeZone: typedUser.timeZone,
        isActive: typedUser.isActive !== false,
        lockUntil: typedUser.lockUntil ? new Date(typedUser.lockUntil).toISOString() : null,
        loginAttempts: typedUser.loginAttempts || 0,
        isRateLimited,
        lockRemainingMinutes,
        lastLogin: typedUser.lastLogin || null,
        whatsappNumber: phone ? maskPhoneNumber(phone) : null,
        whatsappAutomation: typedUser.whatsappAutomation,
        whatsappVerified: typedUser.whatsappVerified,
        pollSchedule: typedUser.pollSchedule || { enabled: true, time: '20:00', frequency: 'daily', customDays: [] },
        weeklyReportSchedule: typedUser.weeklyReportSchedule || { enabled: true, day: 0, time: '09:00' },
        notificationPreferences: typedUser.notificationPreferences,
      },
      habits: typedHabits.map(h => ({
        id: h._id.toString(),
        name: h.name,
        category: h.category,
        type: h.type,
        steps: h.steps,
        order: h.order,
        hidden: h.hidden,
        createdAt: h.createdAt,
        streak: habitStreaks[h._id.toString()] || { current: 0, longest: 0 },
      })),
      logs: typedLogs.map(l => ({
        id: l._id.toString(),
        habitId: l.habitId.toString(),
        date: l.date,
        completed: l.completed,
        stepIndex: l.stepIndex,
        completedAt: l.completedAt,
      })),
      statistics: {
        totalHabits: typedHabits.length,
        totalLogs,
        completedLogs,
        completionRate: completionRate.toFixed(1),
        activityByDate: activityByDate.map(a => ({
          date: a._id,
          total: a.total,
          completed: a.completed,
        })),
      },
    });
  } catch (error: any) {
    if (error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json(
      { error: error.message || 'Failed to fetch user details' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const auth = requireAdminWithRole(request, ['super_admin', 'admin', 'manager']);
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
    const body = await request.json();
    const { preferredTheme, whatsappAction, scheduleSettings, action, confirmation } = body;

    // Handle unlocking rate-limited lockout
    if (action === 'unlock' || action === 'clear_lockout') {
      const targetUser = await User.findById(userIdObj);
      if (!targetUser) return NextResponse.json({ error: 'User not found' }, { status: 404 });

      targetUser.lockUntil = null;
      targetUser.loginAttempts = 0;
      await targetUser.save();

      const masked = maskEmail(targetUser.email);
      void writeAuditLogFromRequest(request, {
        adminId: auth.adminId,
        targetResourceId: targetUser._id.toString(),
        userId: targetUser._id,
        action: 'user_unlock',
        category: AUDIT_CATEGORY.USER_MANAGEMENT,
        details: `User ${masked} rate limit lockout was manually cleared by admin.`,
        metadata: { targetEmail: masked },
        success: true,
      });

      return NextResponse.json({
        success: true,
        message: `Rate-limit lockout cleared for ${masked}. User can log in immediately.`,
        isRateLimited: false,
        lockUntil: null,
      });
    }

    // Handle account suspension / activation
    if (action === 'suspend' || action === 'unsuspend' || typeof body.isActive === 'boolean') {
      const targetUser = await User.findById(userIdObj);
      if (!targetUser) return NextResponse.json({ error: 'User not found' }, { status: 404 });

      const masked = maskEmail(targetUser.email);
      const newStatus = action === 'suspend' ? false : action === 'unsuspend' ? true : body.isActive;

      // Destructive safeguard: If suspending an account, require explicit confirmation
      if (newStatus === false && confirmation !== 'SUSPEND' && confirmation !== targetUser.email && confirmation !== masked) {
        return NextResponse.json(
          { error: 'Secondary confirmation required. Type "SUSPEND" to suspend this account.' },
          { status: 400 }
        );
      }

      targetUser.isActive = newStatus;
      if (newStatus === true) {
        targetUser.lockUntil = null;
        targetUser.loginAttempts = 0;
      }
      await targetUser.save();

      void writeAuditLogFromRequest(request, {
        adminId: auth.adminId,
        targetResourceId: targetUser._id.toString(),
        userId: targetUser._id,
        action: newStatus ? AUDIT_ACTIONS.USER_UNSUSPEND : AUDIT_ACTIONS.USER_SUSPEND,
        category: AUDIT_CATEGORY.USER_MANAGEMENT,
        details: `User ${masked} was ${newStatus ? 'unsuspended/activated' : 'suspended/deactivated'}.`,
        metadata: { targetEmail: masked, newStatus },
        success: true,
      });

      return NextResponse.json({
        success: true,
        message: `User has been ${newStatus ? 'activated' : 'suspended'} successfully.`,
        isActive: targetUser.isActive,
      });
    }

    // Handle schedule settings update
    if (scheduleSettings) {
      const updateFields: any = {};
      
      if (scheduleSettings.pollSchedule) {
        const { enabled, time, frequency, customDays } = scheduleSettings.pollSchedule;
        if (typeof enabled === 'boolean') {
          updateFields['pollSchedule.enabled'] = enabled;
        }
        if (time) {
          updateFields['pollSchedule.time'] = time;
        }
        if (frequency) {
          updateFields['pollSchedule.frequency'] = frequency;
        }
        if (customDays && Array.isArray(customDays)) {
          updateFields['pollSchedule.customDays'] = customDays;
        }
      }
      
      if (scheduleSettings.weeklyReportSchedule) {
        const { enabled, day, time } = scheduleSettings.weeklyReportSchedule;
        if (typeof enabled === 'boolean') {
          updateFields['weeklyReportSchedule.enabled'] = enabled;
        }
        if (day !== undefined) {
          updateFields['weeklyReportSchedule.day'] = day;
        }
        if (time) {
          updateFields['weeklyReportSchedule.time'] = time;
        }
      }
      
      const user = await User.findByIdAndUpdate(
        userIdObj,
        updateFields,
        { returnDocument: 'after' }
      );

      if (!user) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }

      return NextResponse.json({
        success: true,
        message: 'Schedule settings updated successfully',
        pollSchedule: user.pollSchedule,
        weeklyReportSchedule: user.weeklyReportSchedule,
      });
    }

    // Handle WhatsApp-related actions
    if (whatsappAction) {
      if (whatsappAction === 'remove_phone') {
        const user = await User.findByIdAndUpdate(
          userIdObj,
          {
            whatsappNumber: '',
            whatsappNumberEncrypted: '',
            whatsappNumberHash: '',
            whatsappVerified: false,
            whatsappAutomation: false,
          },
          { returnDocument: 'after' }
        );

        if (!user) {
          return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        return NextResponse.json({
          success: true,
          message: 'WhatsApp number removed successfully',
        });
      }

      if (whatsappAction === 'toggle_automation') {
        const { enable } = body;
        const user = await User.findByIdAndUpdate(
          userIdObj,
          { whatsappAutomation: enable },
          { returnDocument: 'after' }
        );

        if (!user) {
          return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        return NextResponse.json({
          success: true,
          message: `WhatsApp automation ${enable ? 'enabled' : 'disabled'} successfully`,
          whatsappAutomation: user.whatsappAutomation,
        });
      }

      if (whatsappAction === 'reset_verification') {
        const user = await User.findByIdAndUpdate(
          userIdObj,
          {
            whatsappVerified: false,
            whatsappVerificationCode: '',
            whatsappAutomation: false,
          },
          { returnDocument: 'after' }
        );

        if (!user) {
          return NextResponse.json({ error: 'User not found' }, { status: 404 });
        }

        return NextResponse.json({
          success: true,
          message: 'WhatsApp verification reset successfully',
        });
      }

      return NextResponse.json({ error: 'Invalid WhatsApp action' }, { status: 400 });
    }

    // Handle theme update
    if (!preferredTheme) {
      return NextResponse.json(
        { error: 'preferredTheme is required' },
        { status: 400 }
      );
    }

    const user = await User.findByIdAndUpdate(
      userIdObj,
      { preferredTheme },
      { returnDocument: 'after' }
    );

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: `Theme "${preferredTheme}" assigned to user`,
      user: {
        id: user._id.toString(),
        email: maskEmail(user.email),
        preferredTheme: user.preferredTheme,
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
    console.error('Admin update user error:', error);
    return NextResponse.json(
      { error: 'Failed to update user' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await connectDB();
    const auth = requireAdminWithRole(request, ['super_admin', 'admin']);

    try {
      requireCsrfCheck(request);
    } catch (csrfErr: any) {
      return NextResponse.json({ error: csrfErr.message || 'CSRF validation failed' }, { status: 403 });
    }

    const { id: userId } = await params;
    if (!mongoose.isValidObjectId(userId)) {
      return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }
    const userIdObj = new mongoose.Types.ObjectId(userId);

    const targetUser = await User.findById(userIdObj);
    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    let body: any = {};
    try {
      body = await request.json();
    } catch {
      // Body might be empty
    }

    const confirmation = body.confirmation || request.headers.get('x-confirmation');
    const adminPassword = body.adminPassword;
    const maskedEmail = maskEmail(targetUser.email);

    // Destructive Action Safeguard: Must confirm with 'DELETE' / masked or exact email OR verify admin password
    let verifiedSafeguard = false;

    if (confirmation === 'DELETE' || confirmation === targetUser.email || confirmation === maskedEmail) {
      verifiedSafeguard = true;
    } else if (adminPassword) {
      const adminDoc = await Admin.findById(auth.adminId);
      if (adminDoc && (await verifyAdminPassword(adminPassword, adminDoc.passwordHash))) {
        verifiedSafeguard = true;
      }
    }

    if (!verifiedSafeguard) {
      return NextResponse.json(
        {
          error: 'Secondary confirmation required. Type "DELETE" or enter your admin password to execute permanent deletion.',
        },
        { status: 400 }
      );
    }

    // Permanently remove habits, logs, and user record
    await Promise.all([
      Habit.deleteMany({ userId: userIdObj }),
      DailyLog.deleteMany({ userId: userIdObj }),
      User.deleteOne({ _id: userIdObj }),
    ]);

    void writeAuditLogFromRequest(request, {
      adminId: auth.adminId,
      targetResourceId: userId,
      userId: userIdObj,
      action: AUDIT_ACTIONS.USER_DELETE,
      category: AUDIT_CATEGORY.USER_MANAGEMENT,
      details: `Permanently deleted user ${maskedEmail} and all associated habits and logs.`,
      metadata: { deletedEmail: maskedEmail, deletedUserId: userId },
      success: true,
    });

    return NextResponse.json({
      success: true,
      message: `User ${maskedEmail} has been permanently deleted.`,
    });
  } catch (error: any) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    if (message.startsWith('Forbidden')) return NextResponse.json({ error: message }, { status: 403 });
    if (message === 'Unauthorized') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    console.error('Delete user error:', error);
    return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return PUT(request, context);
}
