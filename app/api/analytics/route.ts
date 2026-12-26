import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import DailyLog from '@/lib/models/DailyLog';
import Habit from '@/lib/models/Habit';
import User from '@/lib/models/User';
import { requireAuth } from '@/lib/middleware';
import { getToday, isHabitScheduled } from '@/lib/utils';
import mongoose from 'mongoose';

// Generate continuous array of YYYY-MM-DD dates between start and end (inclusive)
function generateDateRange(startStr: string, endStr: string): string[] {
  const dates: string[] = [];
  const curr = new Date(`${startStr}T12:00:00Z`);
  const end = new Date(`${endStr}T12:00:00Z`);

  while (curr <= end) {
    dates.push(curr.toISOString().slice(0, 10));
    curr.setUTCDate(curr.getUTCDate() + 1);
  }
  return dates;
}

function shiftDateStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function todayInTimeZone(timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    return getToday();
  }
}

export async function GET(request: NextRequest) {
  try {
    await connectDB();
    const userId = requireAuth(request);
    const { searchParams } = new URL(request.url);
    const userIdObj = new mongoose.Types.ObjectId(userId);

    // Fetch user first (reused below for weightStats) to honor user's IANA timezone
    const userDoc = await User.findById(userIdObj)
      .select('timeZone weight lastWeightUpdate weightHistory healthGoal')
      .lean();
    const typedUserDoc = userDoc as any;
    const userTimeZone = typeof typedUserDoc?.timeZone === 'string' && typedUserDoc.timeZone ? typedUserDoc.timeZone : 'UTC';
    const userToday = todayInTimeZone(userTimeZone);

    const period = searchParams.get('period'); // weekly, monthly, yearly, custom
    const daysParam = searchParams.get('days');
    const customStart = searchParams.get('startDate');
    const customEnd = searchParams.get('endDate');
    const includeHidden = searchParams.get('includeHidden') === 'true';

    let startDate: string;
    let endDate: string = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : userToday;

    if (customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart)) {
      startDate = customStart;
      if (startDate > endDate) {
        startDate = endDate;
      }
    } else if (period === 'weekly') {
      startDate = shiftDateStr(endDate, -7);
    } else if (period === 'monthly') {
      startDate = shiftDateStr(endDate, -30);
    } else if (period === 'yearly') {
      startDate = shiftDateStr(endDate, -365);
    } else if (daysParam && !isNaN(parseInt(daysParam))) {
      const safeDays = Math.min(365, Math.max(1, parseInt(daysParam, 10)));
      startDate = shiftDateStr(endDate, -safeDays);
    } else {
      startDate = shiftDateStr(endDate, -30);
    }

    // 1. Fetch user habits
    const habitQuery: any = { userId: userIdObj, active: { $ne: false } };
    if (!includeHidden) {
      habitQuery.hidden = { $ne: true };
    }
    const habitsRaw = await Habit.find(habitQuery).lean();
    const habits = habitsRaw as any[];

    // 2. Fetch logs within date range
    const logs = await DailyLog.find({
      userId: userIdObj,
      date: { $gte: startDate, $lte: endDate },
    }).lean();

    // Map logs by `date:habitId` -> Set of completed step indexes (or null for single-step)
    // and track raw log data
    const completedStepsMap = new Map<string, Set<number | null>>();
    const partialStepsMap = new Map<string, Set<number | null>>();

    for (const log of logs as any[]) {
      if (!log.completed) continue;
      const key = `${log.date}:${log.habitId.toString()}`;
      if (!completedStepsMap.has(key)) {
        completedStepsMap.set(key, new Set());
      }
      completedStepsMap.get(key)!.add(log.stepIndex ?? null);
    }

    // Check if habit is fully completed on a given date
    const isHabitFullyCompleted = (habit: any, date: string): boolean => {
      const key = `${date}:${habit._id.toString()}`;
      const completedSteps = completedStepsMap.get(key);
      if (!completedSteps) return false;

      if (habit.type === 'single-step') {
        return completedSteps.has(null) || completedSteps.size > 0;
      }

      // Multi-step: all steps must be completed
      const stepCount = Array.isArray(habit.steps) ? habit.steps.length : 0;
      if (stepCount === 0) return completedSteps.size > 0;
      for (let i = 0; i < stepCount; i++) {
        if (!completedSteps.has(i)) return false;
      }
      return true;
    };

    // Check if habit is partially completed on a given date
    const isHabitPartiallyCompleted = (habit: any, date: string): boolean => {
      if (habit.type !== 'multi-step') return false;
      const key = `${date}:${habit._id.toString()}`;
      const completedSteps = completedStepsMap.get(key);
      if (!completedSteps || completedSteps.size === 0) return false;
      return !isHabitFullyCompleted(habit, date);
    };

    // 3. Compute continuous daily stats with accurate denominators
    const dateRange = generateDateRange(startDate, endDate);
    const formattedCompletionStats: Array<{
      date: string;
      total: number;
      completed: number;
      partial: number;
      rate: number;
    }> = [];

    let totalScheduledOccurrences = 0;
    let totalCompletedOccurrences = 0;
    let totalPartialOccurrences = 0;

    for (const d of dateRange) {
      let scheduledCount = 0;
      let completedCount = 0;
      let partialCount = 0;

      for (const habit of habits) {
        if (isHabitScheduled(habit, d)) {
          scheduledCount++;
          if (isHabitFullyCompleted(habit, d)) {
            completedCount++;
          } else if (isHabitPartiallyCompleted(habit, d)) {
            partialCount++;
          }
        }
      }

      totalScheduledOccurrences += scheduledCount;
      totalCompletedOccurrences += completedCount;
      totalPartialOccurrences += partialCount;

      const rate = scheduledCount > 0 ? Math.round((completedCount / scheduledCount) * 100) : 0;

      formattedCompletionStats.push({
        date: d,
        total: scheduledCount,
        completed: completedCount,
        partial: partialCount,
        rate,
      });
    }

    // 4. Compute Habit-wise stats (with denominators)
    const habitStats = habits.map((habit) => {
      let scheduledCount = 0;
      let completedCount = 0;
      let partialCount = 0;

      for (const d of dateRange) {
        if (isHabitScheduled(habit, d)) {
          scheduledCount++;
          if (isHabitFullyCompleted(habit, d)) {
            completedCount++;
          } else if (isHabitPartiallyCompleted(habit, d)) {
            partialCount++;
          }
        }
      }

      const successRate = scheduledCount > 0 
        ? Math.round((completedCount / scheduledCount) * 100) 
        : null;

      return {
        id: habit._id.toString(),
        name: habit.name,
        category: habit.category,
        type: habit.type,
        stepsCount: Array.isArray(habit.steps) ? habit.steps.length : 1,
        totalScheduled: scheduledCount,
        totalLogs: scheduledCount, // backward compatibility
        completedLogs: completedCount,
        partialLogs: partialCount,
        rate: successRate,
        hidden: Boolean(habit.hidden),
      };
    });

    // 5. Schedule-Aware Streaks (Walk backward up to 365 days)
    const streakStartDate = shiftDateStr(endDate, -365);
    const streakLogs = await DailyLog.find({
      userId: userIdObj,
      date: { $gte: streakStartDate, $lte: endDate },
      completed: true,
    }).lean();

    const streakCompletedSteps = new Map<string, Set<number | null>>();
    for (const log of streakLogs as any[]) {
      const key = `${log.date}:${log.habitId.toString()}`;
      if (!streakCompletedSteps.has(key)) {
        streakCompletedSteps.set(key, new Set());
      }
      streakCompletedSteps.get(key)!.add(log.stepIndex ?? null);
    }

    const checkCompleteForStreak = (habit: any, date: string): boolean => {
      const key = `${date}:${habit._id.toString()}`;
      const completedSteps = streakCompletedSteps.get(key);
      if (!completedSteps) return false;
      if (habit.type === 'single-step') return true;
      const stepCount = Array.isArray(habit.steps) ? habit.steps.length : 0;
      if (stepCount === 0) return completedSteps.size > 0;
      for (let i = 0; i < stepCount; i++) {
        if (!completedSteps.has(i)) return false;
      }
      return true;
    };

    const streakMap = new Map<string, { current: number; longest: number; lastDate: string | null }>();

    for (const habit of habits) {
      const habitId = habit._id.toString();
      let current = 0;
      let longest = 0;
      let runningStreak = 0;
      let lastDate: string | null = null;

      // Start from today or yesterday if today is not yet due/logged
      let cursor = endDate;
      const todayIsScheduled = isHabitScheduled(habit, cursor);
      const todayDone = checkCompleteForStreak(habit, cursor);

      if (!todayDone && !todayIsScheduled) {
        cursor = shiftDateStr(cursor, -1);
      } else if (!todayDone && todayIsScheduled) {
        // If today is scheduled but not finished yet, allow streak to continue from yesterday
        cursor = shiftDateStr(cursor, -1);
      }

      // Walk backward for current streak
      let walk = cursor;
      for (let i = 0; i < 365; i++) {
        if (isHabitScheduled(habit, walk)) {
          if (checkCompleteForStreak(habit, walk)) {
            current++;
            if (!lastDate) lastDate = walk;
          } else {
            // First missed scheduled day breaks current streak
            break;
          }
        }
        walk = shiftDateStr(walk, -1);
      }

      // Calculate longest streak by scanning forward
      runningStreak = 0;
      longest = current;
      let scan = streakStartDate;
      while (scan <= endDate) {
        if (isHabitScheduled(habit, scan)) {
          if (checkCompleteForStreak(habit, scan)) {
            runningStreak++;
            if (runningStreak > longest) longest = runningStreak;
          } else {
            runningStreak = 0;
          }
        }
        scan = shiftDateStr(scan, 1);
      }

      streakMap.set(habitId, { current, longest: Math.max(longest, current), lastDate });
    }

    // 6. Heatmap Data (Last 365 days — reuses streakLogs, eliminating a duplicate 365-day DB scan)
    const heatmap: Record<string, number> = {};
    (streakLogs as any[]).forEach((log) => {
      const d = log.date;
      heatmap[d] = (heatmap[d] || 0) + 1;
    });

    // 7. Weekday Distribution Analysis
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const weekdayBuckets: Record<number, { scheduled: number; completed: number }> = {
      0: { scheduled: 0, completed: 0 },
      1: { scheduled: 0, completed: 0 },
      2: { scheduled: 0, completed: 0 },
      3: { scheduled: 0, completed: 0 },
      4: { scheduled: 0, completed: 0 },
      5: { scheduled: 0, completed: 0 },
      6: { scheduled: 0, completed: 0 },
    };

    for (const stat of formattedCompletionStats) {
      const dayIdx = new Date(`${stat.date}T12:00:00Z`).getUTCDay();
      weekdayBuckets[dayIdx].scheduled += stat.total;
      weekdayBuckets[dayIdx].completed += stat.completed;
    }

    const weekdayList = [1, 2, 3, 4, 5, 6, 0].map((idx) => {
      const b = weekdayBuckets[idx];
      const rate = b.scheduled > 0 ? Math.round((b.completed / b.scheduled) * 100) : 0;
      return {
        day: dayNames[idx],
        dayIndex: idx,
        scheduled: b.scheduled,
        completed: b.completed,
        rate,
      };
    });

    // 8. Trend: Week-over-week (average only scheduled days so rest days don't skew rates)
    const recent7 = formattedCompletionStats.slice(-7).filter((s) => s.total > 0);
    const prev7 = formattedCompletionStats.slice(-14, -7).filter((s) => s.total > 0);
    const r7 = recent7.length > 0 ? recent7.reduce((a, s) => a + s.completed / s.total, 0) / recent7.length : 0;
    const p7 = prev7.length > 0 ? prev7.reduce((a, s) => a + s.completed / s.total, 0) / prev7.length : 0;
    const trendPct = p7 > 0 ? Math.round(((r7 - p7) / p7) * 100) : 0;

    // 9. Weight Analytics (reuses userDoc fetched above)
    const rawHistory = (typedUserDoc?.weightHistory || []).sort((a: any, b: any) => 
      a.date.localeCompare(b.date)
    );

    let weightHistory = [...rawHistory];
    if (!typedUserDoc?.weightHistory && typeof typedUserDoc?.weight === 'number' && typedUserDoc.weight > 0) {
      const initDate = typedUserDoc.lastWeightUpdate 
        ? new Date(typedUserDoc.lastWeightUpdate).toISOString().split('T')[0]
        : userToday;
      weightHistory = [{ weight: typedUserDoc.weight, date: initDate, note: 'Initial calibration' }];
    }

    const isBaselineOnly = weightHistory.length === 1;
    const currentWeight = typedUserDoc?.weight || (weightHistory.length > 0 ? weightHistory[weightHistory.length - 1].weight : null);
    const startingWeight = weightHistory.length > 0 ? weightHistory[0].weight : currentWeight;
    const totalChange = isBaselineOnly 
      ? null 
      : (currentWeight !== null && startingWeight !== null ? +(currentWeight - startingWeight).toFixed(1) : 0);

    // Monthly aggregates
    const monthlyMap = new Map<string, { total: number; count: number; lastWeight: number }>();
    weightHistory.forEach((item: any) => {
      const monthKey = item.date.substring(0, 7);
      if (!monthlyMap.has(monthKey)) {
        monthlyMap.set(monthKey, { total: 0, count: 0, lastWeight: item.weight });
      }
      const m = monthlyMap.get(monthKey)!;
      m.total += item.weight;
      m.count += 1;
      m.lastWeight = item.weight;
    });

    const monthlyStats = Array.from(monthlyMap.entries()).map(([month, data]) => ({
      month,
      avgWeight: +(data.total / data.count).toFixed(1),
      lastWeight: data.lastWeight,
      logCount: data.count,
    }));

    // 10. Gym & Workout Analytics (real persisted workoutData logs)
    const habitNameById = new Map<string, string>();
    for (const h of habits) {
      habitNameById.set(h._id.toString(), h.name || 'Workout');
    }

    const todayMs = new Date(`${userToday}T12:00:00Z`).getTime();
    const intensityScoreMap: Record<'low' | 'medium' | 'high', number> = { low: 1, medium: 2, high: 3 };
    let totalSessions = 0;
    let totalVolumeKg = 0;
    let totalCalories = 0;
    let totalDurationMin = 0;
    let totalCompletedSets = 0;
    let intensityScoreSum = 0;

    const workoutDailyMap = new Map<string, { volumeKg: number; calories: number; durationMin: number; sessions: number }>();
    const prMap = new Map<string, {
      displayName: string;
      bestWeightKg: number;
      bestReps: number;
      estimated1RM: number;
      totalVolumeKg: number;
      sessionDates: Set<string>;
      lastDate: string;
      lastWeightKg: number;
    }>();

    const recentSessions: Array<{
      id: string;
      habitId: string;
      habitName: string;
      date: string;
      intensity: 'low' | 'medium' | 'high';
      durationMin: number;
      caloriesBurned: number;
      totalVolumeKg: number;
      completedSets: number;
      exercises: Array<{ name: string; sets: Array<{ reps?: number; weight?: number; duration?: number; completed: boolean }>; notes?: string }>;
    }> = [];

    for (const log of logs as any[]) {
      if (!log.completed || !log.workoutData) continue;
      const wd = log.workoutData;
      const exercises = Array.isArray(wd.exercises) ? wd.exercises : [];
      const intensity: 'low' | 'medium' | 'high' = ['low', 'medium', 'high'].includes(wd.intensity) ? wd.intensity : 'medium';
      const durationMin = Number.isFinite(Number(wd.totalDuration)) ? Math.max(0, Number(wd.totalDuration)) : 0;
      const caloriesBurned = Number.isFinite(Number(wd.caloriesBurned)) ? Math.max(0, Number(wd.caloriesBurned)) : 0;

      let sessionVolume = 0;
      let sessionSets = 0;

      for (const ex of exercises) {
        const rawName = typeof ex?.name === 'string' ? ex.name.trim() : '';
        const normKey = rawName
          .replace(/^\d+[\.\)]\s*/, '')
          .split(':')[0]
          .replace(/\(.*?\)/g, '')
          .replace(/\[.*?\]/g, '')
          .trim()
          .toLowerCase();
        const sets = Array.isArray(ex?.sets) ? ex.sets : [];

        for (const s of sets) {
          if (!s?.completed && !(Number(s?.weight) > 0)) continue;
          const w = Number.isFinite(Number(s?.weight)) ? Math.max(0, Number(s.weight)) : 0;
          const r = Number.isFinite(Number(s?.reps)) ? Math.max(0, Number(s.reps)) : 0;
          sessionVolume += w * r;
          sessionSets += 1;

          if (normKey && w > 0) {
            const est1RM = r > 1 ? Math.round(w * (1 + r / 30) * 10) / 10 : w;
            const existing = prMap.get(normKey);
            if (!existing) {
              prMap.set(normKey, {
                displayName: rawName.replace(/^\d+[\.\)]\s*/, '').split(':')[0].trim() || rawName,
                bestWeightKg: w,
                bestReps: r,
                estimated1RM: est1RM,
                totalVolumeKg: w * r,
                sessionDates: new Set([log.date]),
                lastDate: log.date,
                lastWeightKg: w,
              });
            } else {
              existing.totalVolumeKg += w * r;
              existing.sessionDates.add(log.date);
              if (est1RM > existing.estimated1RM || (est1RM === existing.estimated1RM && w > existing.bestWeightKg)) {
                existing.bestWeightKg = w;
                existing.bestReps = r;
                existing.estimated1RM = est1RM;
              }
              if (log.date >= existing.lastDate) {
                existing.lastDate = log.date;
                existing.lastWeightKg = w;
              }
            }
          }
        }
      }

      sessionVolume = Math.round(sessionVolume);
      totalSessions += 1;
      totalVolumeKg += sessionVolume;
      totalCalories += caloriesBurned;
      totalDurationMin += durationMin;
      totalCompletedSets += sessionSets;
      intensityScoreSum += intensityScoreMap[intensity];

      const dayAgg = workoutDailyMap.get(log.date) || { volumeKg: 0, calories: 0, durationMin: 0, sessions: 0 };
      dayAgg.volumeKg += sessionVolume;
      dayAgg.calories += caloriesBurned;
      dayAgg.durationMin += durationMin;
      dayAgg.sessions += 1;
      workoutDailyMap.set(log.date, dayAgg);

      recentSessions.push({
        id: log._id.toString(),
        habitId: log.habitId.toString(),
        habitName: habitNameById.get(log.habitId.toString()) || 'Workout',
        date: log.date,
        intensity,
        durationMin,
        caloriesBurned,
        totalVolumeKg: sessionVolume,
        completedSets: sessionSets,
        exercises,
      });
    }

    const avgIntensityScore = totalSessions > 0 ? intensityScoreSum / totalSessions : 0;
    const avgIntensity: 'low' | 'medium' | 'high' | null =
      totalSessions === 0 ? null : avgIntensityScore >= 2.5 ? 'high' : avgIntensityScore >= 1.5 ? 'medium' : 'low';

    const workoutDailyChart = Array.from(workoutDailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, agg]) => ({ date, ...agg }));

    const personalRecords = Array.from(prMap.values())
      .map((pr) => {
        const lastMs = new Date(`${pr.lastDate}T12:00:00Z`).getTime();
        const daysSinceLast = Math.max(0, Math.round((todayMs - lastMs) / 86_400_000));
        const status: 'overload' | 'layoff-reset' | 'steady' =
          daysSinceLast > 7 ? 'layoff-reset' : 'overload';
        const nextTargetWeightKg =
          status === 'layoff-reset'
            ? Math.max(2.5, Math.round(pr.lastWeightKg * 0.9 * 2) / 2)
            : Math.round((pr.lastWeightKg + 2.5) * 2) / 2;
        return {
          exerciseName: pr.displayName,
          bestWeightKg: pr.bestWeightKg,
          bestReps: pr.bestReps,
          estimated1RM: pr.estimated1RM,
          totalVolumeKg: Math.round(pr.totalVolumeKg),
          sessionsCount: pr.sessionDates.size,
          lastDate: pr.lastDate,
          daysSinceLast,
          status,
          nextTargetWeightKg,
        };
      })
      .sort((a, b) => b.estimated1RM - a.estimated1RM)
      .slice(0, 8);

    recentSessions.sort((a, b) => b.date.localeCompare(a.date));

    return NextResponse.json({
      startDate,
      endDate,
      totalScheduled: totalScheduledOccurrences,
      totalCompleted: totalCompletedOccurrences,
      totalPartial: totalPartialOccurrences,
      overallCompletionRate: totalScheduledOccurrences > 0 
        ? Math.round((totalCompletedOccurrences / totalScheduledOccurrences) * 100) 
        : null,
      completionStats: formattedCompletionStats,
      habitStats,
      streaks: Object.fromEntries(streakMap),
      heatmap,
      weekdayStats: weekdayList,
      trend: {
        thisWeekRate: Math.round(r7 * 100),
        prevWeekRate: Math.round(p7 * 100),
        changePercent: trendPct,
      },
      weightStats: {
        currentWeight,
        startingWeight,
        totalChange,
        isBaselineOnly,
        lastWeightUpdate: typedUserDoc?.lastWeightUpdate || null,
        healthGoal: typedUserDoc?.healthGoal || 'maintain',
        history: weightHistory,
        monthlyStats,
      },
      workoutStats: {
        totalSessions,
        totalVolumeKg: Math.round(totalVolumeKg),
        totalCalories: Math.round(totalCalories),
        totalDurationMin: Math.round(totalDurationMin),
        totalCompletedSets,
        avgIntensity,
        dailyChart: workoutDailyChart,
        personalRecords,
        recentSessions: recentSessions.slice(0, 12),
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Failed to fetch analytics' },
      { status: error.message === 'Unauthorized' ? 401 : 500 }
    );
  }
}
