'use client';

import { useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Dumbbell,
  Flame,
  Clock,
  Trophy,
  TrendingUp,
  ChevronDown,
  ArrowUpRight,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  Activity,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { WorkoutAnalyticsStats } from '@/types';
import { calculateVolume } from '@/lib/workout-progression';

interface GymShowcaseSectionProps {
  workoutStats?: WorkoutAnalyticsStats | null;
  isDarkMode?: boolean;
}

const intensityBadge: Record<'low' | 'medium' | 'high', string> = {
  low: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25',
  medium: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/10 dark:text-orange-300 dark:border-orange-500/25',
  high: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/25',
};

function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(`${dateStr}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function GymShowcaseSection({
  workoutStats,
  isDarkMode = false,
}: GymShowcaseSectionProps) {
  const [chartMetric, setChartMetric] = useState<'volumeKg' | 'calories'>('volumeKg');
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  const hasSessions = Boolean(workoutStats && workoutStats.totalSessions > 0);
  const kpis = [
    {
      label: 'Sessions',
      value: `${workoutStats?.totalSessions ?? 0}`,
      sub: `${workoutStats?.totalCompletedSets ?? 0} sets done`,
      icon: Dumbbell,
      accent: 'text-orange-600 dark:text-orange-400',
      iconBg: 'bg-orange-500/10 border-orange-200/70 dark:border-orange-500/25',
    },
    {
      label: 'Total Volume',
      value: `${(workoutStats?.totalVolumeKg ?? 0).toLocaleString()} kg`,
      sub: 'Cumulative load moved',
      icon: TrendingUp,
      accent: 'text-indigo-600 dark:text-indigo-400',
      iconBg: 'bg-indigo-500/10 border-indigo-200/70 dark:border-indigo-500/25',
    },
    {
      label: 'Calories Burned',
      value: `${(workoutStats?.totalCalories ?? 0).toLocaleString()}`,
      sub: 'kcal across workouts',
      icon: Flame,
      accent: 'text-rose-600 dark:text-rose-400',
      iconBg: 'bg-rose-500/10 border-rose-200/70 dark:border-rose-500/25',
    },
    {
      label: 'Training Time',
      value: `${workoutStats?.totalDurationMin ?? 0} min`,
      sub: workoutStats?.avgIntensity ? `Avg intensity: ${workoutStats.avgIntensity}` : 'No sessions yet',
      icon: Clock,
      accent: 'text-emerald-600 dark:text-emerald-400',
      iconBg: 'bg-emerald-500/10 border-emerald-200/70 dark:border-emerald-500/25',
    },
  ];

  const chartData = (workoutStats?.dailyChart || []).map((d) => ({
    ...d,
    label: formatShortDate(d.date),
  }));

  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="relative z-10 rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-slate-900/90 p-4 sm:p-6 lg:p-7 shadow-xs space-y-6 overflow-hidden"
    >
      {/* Subtle ambient glow */}
      <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-orange-500/[0.06] blur-3xl dark:bg-orange-500/[0.08]" />

      {/* Header */}
      <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500/15 to-rose-500/15 text-orange-600 dark:text-orange-400 border border-orange-200/60 dark:border-orange-500/30 shadow-xs">
            <Dumbbell size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-orange-600 dark:text-orange-400">
                Strength & Gym
              </span>
              {hasSessions && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-500/20">
                  <Activity size={10} /> Live Logs
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-white">
              Gym Volume, PRs & Sessions
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Real progressive overload tracking powered by your logged sets, reps, and weights.
            </p>
          </div>
        </div>

        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 px-4 py-2 text-xs font-black text-white shadow-md shadow-orange-500/20 hover:brightness-105 active:scale-95 transition shrink-0"
        >
          <Dumbbell size={14} />
          <span>{hasSessions ? 'Log Workout' : 'Start First Session'}</span>
        </Link>
      </div>

      {/* KPI Bento Grid */}
      <div className="relative grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((kpi, idx) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: idx * 0.06, duration: 0.35 }}
            whileHover={{ y: -2 }}
            className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 sm:p-4 transition-shadow hover:shadow-md"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {kpi.label}
              </span>
              <span className={`flex h-7 w-7 items-center justify-center rounded-xl border ${kpi.iconBg} ${kpi.accent}`}>
                <kpi.icon size={13} />
              </span>
            </div>
            <p className="mt-2 text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white tabular-nums">
              {kpi.value}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 capitalize">
              {kpi.sub}
            </p>
          </motion.div>
        ))}
      </div>

      {!hasSessions ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-8 sm:p-10 text-center space-y-3"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-500">
            <Sparkles size={22} />
          </div>
          <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
            No gym sessions logged in this period
          </h3>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Open any Fitness or Workout habit on your Dashboard to log sets, reps, and weights. Your volume trend, estimated 1RMs, and progressive overload targets appear here automatically.
          </p>
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
          {/* Volume / Calories Chart */}
          <div className="xl:col-span-3 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {chartMetric === 'volumeKg' ? 'Training Volume Trend' : 'Calories Burned Trend'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {chartData.length} active workout {chartData.length === 1 ? 'day' : 'days'}
                </p>
              </div>
              <div className="flex p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
                {[
                  { id: 'volumeKg' as const, label: 'Volume' },
                  { id: 'calories' as const, label: 'Calories' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChartMetric(tab.id)}
                    className={`relative px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-md transition-colors ${
                      chartMetric === tab.id
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {chartMetric === tab.id && (
                      <motion.span
                        layoutId="gym-chart-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                        className="absolute inset-0 -z-0 rounded-md bg-white dark:bg-slate-900 shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {chartData.length >= 2 ? (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gymVolumeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={chartMetric === 'volumeKg' ? '#f97316' : '#f43f5e'} stopOpacity={0.35} />
                        <stop offset="95%" stopColor={chartMetric === 'volumeKg' ? '#f97316' : '#f43f5e'} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDarkMode ? '#1e293b' : '#e2e8f0'} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: isDarkMode ? '#94a3b8' : '#64748b' }} />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fontSize: 11, fill: isDarkMode ? '#94a3b8' : '#64748b' }}
                      tickFormatter={(v) => (chartMetric === 'volumeKg' ? `${v}` : `${v}`)}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 shadow-lg text-xs space-y-1">
                            <p className="font-black text-slate-900 dark:text-white">{formatShortDate(d.date)}</p>
                            <p className="font-bold text-orange-600 dark:text-orange-400">
                              {d.volumeKg.toLocaleString()} kg volume
                            </p>
                            <p className="font-semibold text-rose-600 dark:text-rose-400">
                              {d.calories} kcal • {d.durationMin} min
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey={chartMetric}
                      stroke={chartMetric === 'volumeKg' ? '#f97316' : '#f43f5e'}
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#gymVolumeGrad)"
                      activeDot={{ r: 5, strokeWidth: 0 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-60 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center p-4">
                <p className="text-2xl font-black text-orange-600 dark:text-orange-400 tabular-nums">
                  {chartMetric === 'volumeKg'
                    ? `${chartData[0]?.volumeKg.toLocaleString() ?? 0} kg`
                    : `${chartData[0]?.calories ?? 0} kcal`}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Log one more workout day to unlock the progression curve.
                </p>
              </div>
            )}
          </div>

          {/* Personal Records & Progressive Overload Leaderboard */}
          <div className="xl:col-span-2 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy size={16} className="text-amber-500" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  PRs & Next Targets
                </h3>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Est. 1RM
              </span>
            </div>

            {workoutStats?.personalRecords.length ? (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {workoutStats.personalRecords.map((pr, idx) => (
                  <motion.div
                    key={pr.exerciseName}
                    initial={{ opacity: 0, x: 8 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: idx * 0.04 }}
                    className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                        {pr.exerciseName}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        Best: {pr.bestWeightKg} kg × {pr.bestReps} • 1RM ~{pr.estimated1RM} kg
                      </p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-black tabular-nums ${
                        pr.status === 'layoff-reset'
                          ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25'
                      }`}
                    >
                      {pr.status === 'layoff-reset' ? (
                        <ShieldAlert size={11} />
                      ) : (
                        <ArrowUpRight size={11} />
                      )}
                      {pr.nextTargetWeightKg} kg
                    </span>
                  </motion.div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                Add weight & reps to your exercises to calculate PRs and next targets.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Recent Gym Sessions Feed */}
      {hasSessions && workoutStats?.recentSessions.length ? (
        <div className="space-y-2.5">
          <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-slate-500">
            Recent Logged Sessions
          </h3>
          <div className="space-y-2">
            {workoutStats.recentSessions.slice(0, 6).map((session) => {
              const isOpen = expandedSessionId === session.id;
              return (
                <div
                  key={session.id}
                  className="rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900/70 overflow-hidden transition-colors hover:border-orange-300/70 dark:hover:border-orange-500/30"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedSessionId(isOpen ? null : session.id)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400">
                        <Dumbbell size={16} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                            {session.habitName}
                          </p>
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-black uppercase ${intensityBadge[session.intensity]}`}>
                            {session.intensity}
                          </span>
                        </div>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatShortDate(session.date)} • {session.exercises.length} exercises • {session.completedSets} sets • {session.durationMin} min
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right hidden sm:block">
                        <p className="text-xs font-black text-slate-900 dark:text-white tabular-nums">
                          {session.totalVolumeKg.toLocaleString()} kg
                        </p>
                        <p className="text-[10px] font-semibold text-rose-500 tabular-nums">
                          {session.caloriesBurned} kcal
                        </p>
                      </div>
                      <ChevronDown
                        size={16}
                        className={`text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22 }}
                        className="overflow-hidden border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30"
                      >
                        <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {session.exercises.map((ex, i) => {
                            const exVol = Math.round(calculateVolume([ex]));
                            return (
                              <div
                                key={`${ex.name}-${i}`}
                                className="rounded-xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                                    {ex.name}
                                  </p>
                                  <span className="text-[10px] font-bold text-orange-600 dark:text-orange-400 tabular-nums shrink-0">
                                    {exVol.toLocaleString()} kg
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {ex.sets.map((s, si) => (
                                    <span
                                      key={si}
                                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                        s.completed
                                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                      }`}
                                    >
                                      {s.completed && <CheckCircle2 size={9} />}
                                      {s.weight ?? 0}×{s.reps ?? 0}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </motion.section>
  );
}
