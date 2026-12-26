'use client';

import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Save,
  Plus,
  Trash2,
  Heart,
  Brain,
  Dumbbell,
  Utensils,
  Briefcase,
  Target,
  TrendingUp,
  Users,
  Wallet,
  Check,
  Flame,
  Clock,
  Sparkles,
  FileText,
  ArrowUpRight,
  ShieldAlert,
} from 'lucide-react';
import { DailyLog, ExerciseEntry, Habit, SubActivity, WorkoutData } from '@/types';
import { useIsMobile } from '@/hooks/use-responsive';
import {
  calculateProgression,
  calculateVolume,
  estimateWorkoutCalories,
  saveExerciseHistory,
} from '@/lib/workout-progression';

const CATEGORIES = {
  Health: { icon: Heart, color: 'rose' },
  Fitness: { icon: Dumbbell, color: 'orange' },
  Workout: { icon: Dumbbell, color: 'orange' },
  Productivity: { icon: Briefcase, color: 'blue' },
  Mindfulness: { icon: Brain, color: 'purple' },
  Growth: { icon: TrendingUp, color: 'emerald' },
  Diet: { icon: Utensils, color: 'amber' },
  Finance: { icon: Wallet, color: 'green' },
  Social: { icon: Users, color: 'cyan' },
  Other: { icon: Target, color: 'slate' },
} as const;

type CategoryKey = keyof typeof CATEGORIES;

interface TrackHabitDrawerProps {
  habit: Habit;
  initialAdvancedMode?: boolean;
  selectedDate?: string;
  existingLog?: DailyLog;
  onConfirm: (note: string, subActivities?: SubActivity[], workoutData?: WorkoutData) => void;
  onCancel: () => void;
}

function isGymHabit(habit: Habit): boolean {
  if (habit.category === 'Fitness' || habit.category === 'Workout') return true;
  return /\b(gym|workout|lift|strength|push|pull|leg|chest|back|shoulder|arm|ppl|hypertrophy|squat|bench|deadlift)\b/i.test(
    habit.name
  );
}

function buildInitialExercises(habit: Habit, existingLog: DailyLog | undefined, selectedDate: string): ExerciseEntry[] {
  if (existingLog?.workoutData?.exercises?.length) {
    return existingLog.workoutData.exercises.map((ex) => ({
      name: ex.name,
      notes: ex.notes,
      sets: ex.sets.length
        ? ex.sets.map((s) => ({
            reps: s.reps ?? 8,
            weight: s.weight ?? 0,
            duration: s.duration,
            completed: Boolean(s.completed),
          }))
        : [{ reps: 8, weight: 20, completed: false }],
    }));
  }

  if (habit.steps?.length) {
    return habit.steps.slice(0, 10).map((step) => {
      const prog = calculateProgression(step.name, selectedDate);
      return {
        name: step.name,
        sets: [
          { reps: prog.suggestedReps, weight: prog.suggestedWeight, completed: false },
          { reps: prog.suggestedReps, weight: prog.suggestedWeight, completed: false },
          { reps: prog.suggestedReps, weight: prog.suggestedWeight, completed: false },
        ],
      };
    });
  }

  const fallbackName = 'Compound Lift';
  const prog = calculateProgression(fallbackName, selectedDate);
  return [
    {
      name: '',
      sets: [
        { reps: prog.suggestedReps, weight: 20, completed: false },
        { reps: prog.suggestedReps, weight: 20, completed: false },
        { reps: prog.suggestedReps, weight: 20, completed: false },
      ],
    },
  ];
}

export default function TrackHabitDrawer({
  habit,
  initialAdvancedMode = false,
  selectedDate = new Date().toISOString().split('T')[0],
  existingLog,
  onConfirm,
  onCancel,
}: TrackHabitDrawerProps) {
  const isMobile = useIsMobile();
  const gymDefault = Boolean(existingLog?.workoutData) || isGymHabit(habit);

  const [mode, setMode] = useState<'workout' | 'note'>(gymDefault ? 'workout' : 'note');
  const [note, setNote] = useState(existingLog?.activityNote || '');
  const [subActivities, setSubActivities] = useState<SubActivity[]>(
    existingLog?.subActivities?.length ? existingLog.subActivities : habit.subActivities || []
  );

  // Gym workout state
  const [exercises, setExercises] = useState<ExerciseEntry[]>(() =>
    buildInitialExercises(habit, existingLog, selectedDate)
  );
  const [duration, setDuration] = useState<number>(existingLog?.workoutData?.totalDuration || 45);
  const [intensity, setIntensity] = useState<'low' | 'medium' | 'high'>(
    existingLog?.workoutData?.intensity || 'medium'
  );
  const [goal, setGoal] = useState<'weight-loss' | 'maintain' | 'weight-gain'>(
    existingLog?.workoutData?.goal || 'maintain'
  );

  const categoryConfig = CATEGORIES[habit.category as CategoryKey] || CATEGORIES.Other;

  const liveMetrics = useMemo(() => {
    const validExercises = exercises.filter((e) => e.name.trim().length > 0 || e.sets.some((s) => s.completed));
    const totalVolumeKg = Math.round(calculateVolume(validExercises));
    const completedSets = validExercises.reduce(
      (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
      0
    );
    const totalSets = validExercises.reduce((sum, ex) => sum + ex.sets.length, 0);
    const estimatedCalories = estimateWorkoutCalories(totalVolumeKg, duration, intensity);
    return { totalVolumeKg, completedSets, totalSets, estimatedCalories };
  }, [exercises, duration, intensity]);

  const addExercise = () => {
    setExercises((prev) => [
      ...prev,
      {
        name: '',
        sets: [
          { reps: 8, weight: 20, completed: false },
          { reps: 8, weight: 20, completed: false },
          { reps: 8, weight: 20, completed: false },
        ],
      },
    ]);
  };

  const removeExercise = (exIdx: number) => {
    setExercises((prev) => prev.filter((_, i) => i !== exIdx));
  };

  const updateExerciseName = (exIdx: number, name: string) => {
    setExercises((prev) => prev.map((ex, i) => (i === exIdx ? { ...ex, name } : ex)));
  };

  const applyProgressionTarget = (exIdx: number, weight: number, reps: number) => {
    setExercises((prev) =>
      prev.map((ex, i) =>
        i === exIdx
          ? {
              ...ex,
              sets: ex.sets.map((s) => ({ ...s, weight, reps })),
            }
          : ex
      )
    );
  };

  const addSet = (exIdx: number) => {
    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const last = ex.sets[ex.sets.length - 1] || { reps: 8, weight: 20, completed: false };
        return {
          ...ex,
          sets: [...ex.sets, { reps: last.reps ?? 8, weight: last.weight ?? 20, completed: false }],
        };
      })
    );
  };

  const removeSet = (exIdx: number, setIdx: number) => {
    setExercises((prev) =>
      prev.map((ex, i) =>
        i === exIdx ? { ...ex, sets: ex.sets.filter((_, si) => si !== setIdx) } : ex
      )
    );
  };

  const updateSet = (
    exIdx: number,
    setIdx: number,
    patch: Partial<{ reps: number; weight: number; completed: boolean }>
  ) => {
    setExercises((prev) =>
      prev.map((ex, i) =>
        i === exIdx
          ? {
              ...ex,
              sets: ex.sets.map((s, si) => (si === setIdx ? { ...s, ...patch } : s)),
            }
          : ex
      )
    );
  };

  const addSubActivity = () => {
    setSubActivities([...subActivities, { name: '', type: 'text', value: '' }]);
  };

  const updateSubActivity = (index: number, field: keyof SubActivity, value: string) => {
    const updated = [...subActivities];
    updated[index] = { ...updated[index], [field]: value };
    setSubActivities(updated);
  };

  const removeSubActivity = (index: number) => {
    setSubActivities(subActivities.filter((_, i) => i !== index));
  };

  const handleSave = () => {
    let finalNote = note.trim();

    const finalSubActivities: SubActivity[] = subActivities
      .filter((s) => s && typeof s.name === 'string' && s.name.trim().length > 0)
      .map((s) => ({
        name: s.name.trim(),
        type: (['text', 'number', 'reps', 'duration', 'kg'].includes(s.type) ? s.type : 'text') as SubActivity['type'],
        value: s.value !== undefined && s.value !== null ? String(s.value) : '',
      }));

    if (mode === 'workout') {
      const cleanedExercises: ExerciseEntry[] = exercises
        .filter((ex) => ex.name.trim().length > 0)
        .map((ex) => ({
          name: ex.name.trim(),
          notes: ex.notes?.trim() || undefined,
          sets: ex.sets.map((s) => ({
            reps: Math.max(0, Number(s.reps) || 0),
            weight: Math.max(0, Number(s.weight) || 0),
            duration: s.duration,
            completed: Boolean(s.completed),
          })),
        }));

      if (cleanedExercises.length > 0) {
        const totalVolumeKg = Math.round(calculateVolume(cleanedExercises));
        const completedSetsCount = cleanedExercises.reduce(
          (sum, ex) => sum + ex.sets.filter((s) => s.completed).length,
          0
        );
        const caloriesBurned = estimateWorkoutCalories(totalVolumeKg, duration, intensity);

        // Save best lift of each exercise for future progressive overload / layoff deload detection
        for (const ex of cleanedExercises) {
          const activeSets = ex.sets.filter((s) => s.completed || (s.weight ?? 0) > 0);
          if (!activeSets.length) continue;
          const bestSet = activeSets.reduce((best, cur) =>
            (cur.weight ?? 0) > (best.weight ?? 0) ? cur : best
          );
          if ((bestSet.weight ?? 0) > 0) {
            saveExerciseHistory(
              ex.name,
              bestSet.weight ?? 0,
              bestSet.reps ?? 0,
              selectedDate,
              activeSets.length
            );
          }
        }

        const workoutData: WorkoutData = {
          exercises: cleanedExercises,
          totalDuration: Math.max(1, Number(duration) || 45),
          caloriesBurned,
          intensity,
          goal,
        };

        if (!finalNote) {
          finalNote = `${cleanedExercises.length} exercises • ${completedSetsCount} sets • ${totalVolumeKg.toLocaleString()} kg`;
        }

        onConfirm(finalNote, finalSubActivities, workoutData);
        return;
      }
    }

    if (!finalNote && finalSubActivities.length > 0) {
      const parts = finalSubActivities
        .filter((s) => s.value !== undefined && s.value !== null && String(s.value).trim() !== '')
        .map((s) => `${s.name}: ${s.value}`);
      if (parts.length > 0) {
        finalNote = parts.join(' • ');
      }
    }

    onConfirm(finalNote, finalSubActivities);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-end p-0 sm:p-4"
    >
      <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={onCancel} />

      <motion.div
        initial={isMobile ? { y: '100%' } : { x: '100%', opacity: 0 }}
        animate={isMobile ? { y: 0 } : { x: 0, opacity: 1 }}
        exit={isMobile ? { y: '100%' } : { x: '100%', opacity: 0 }}
        transition={{ type: 'spring', damping: 28, stiffness: 300 }}
        className={`relative w-full ${
          isMobile ? 'h-[92vh] rounded-t-3xl' : 'max-w-lg h-full rounded-l-3xl'
        } bg-white dark:bg-[#11131C] shadow-2xl flex flex-col overflow-hidden border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-white/[0.08]`}
      >
        {isMobile && (
          <div className="w-12 h-1.5 bg-slate-200 dark:bg-zinc-800 rounded-full mx-auto mt-3 mb-1 shrink-0" />
        )}

        {/* Header */}
        <div className="px-5 sm:px-6 pt-4 pb-3 border-b border-slate-100 dark:border-zinc-800/80 shrink-0 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                  mode === 'workout'
                    ? 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-500/30'
                    : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border-indigo-100 dark:border-indigo-900/40'
                }`}
              >
                <categoryConfig.icon size={21} />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight leading-tight truncate">
                  {mode === 'workout' ? 'Log Gym Session' : 'Track Habit'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 font-bold uppercase tracking-wider truncate">
                  {habit.name} • {selectedDate}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close drawer"
              className="p-2 hover:bg-slate-100 dark:hover:bg-zinc-800 rounded-full transition-colors text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
            >
              <X size={20} />
            </button>
          </div>

          {/* Animated Mode Switcher */}
          <div className="relative grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200/70 dark:border-zinc-800">
            {[
              { id: 'workout' as const, label: 'Gym Workout', icon: Dumbbell },
              { id: 'note' as const, label: initialAdvancedMode ? 'Metrics & Note' : 'Quick Note', icon: FileText },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`relative z-10 flex items-center justify-center gap-1.5 py-2 text-xs font-extrabold rounded-lg transition-colors ${
                    active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-zinc-400 hover:text-slate-700 dark:hover:text-zinc-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="drawer-mode-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 -z-10 rounded-lg bg-white dark:bg-zinc-800 shadow-sm border border-slate-200/60 dark:border-white/[0.06]"
                    />
                  )}
                  <Icon size={14} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 pb-32">
          <AnimatePresence mode="wait">
            {mode === 'workout' ? (
              <motion.div
                key="workout-mode"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                {/* Live Animated Workout Stats Bar */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    {
                      label: 'Volume',
                      value: `${liveMetrics.totalVolumeKg.toLocaleString()} kg`,
                      icon: Dumbbell,
                      color: 'text-orange-600 dark:text-orange-400',
                      bg: 'bg-orange-50/70 dark:bg-orange-500/10 border-orange-200/70 dark:border-orange-500/20',
                    },
                    {
                      label: 'Sets Done',
                      value: `${liveMetrics.completedSets}/${liveMetrics.totalSets}`,
                      icon: Check,
                      color: 'text-emerald-600 dark:text-emerald-400',
                      bg: 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200/70 dark:border-emerald-500/20',
                    },
                    {
                      label: 'Est. Burn',
                      value: `${liveMetrics.estimatedCalories} kcal`,
                      icon: Flame,
                      color: 'text-rose-600 dark:text-rose-400',
                      bg: 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-200/70 dark:border-rose-500/20',
                    },
                  ].map((stat) => (
                    <motion.div
                      key={stat.label}
                      layout
                      className={`rounded-2xl border p-2.5 sm:p-3 ${stat.bg}`}
                    >
                      <div className={`flex items-center gap-1 text-[10px] font-black uppercase tracking-wider ${stat.color}`}>
                        <stat.icon size={11} />
                        <span>{stat.label}</span>
                      </div>
                      <motion.p
                        key={stat.value}
                        initial={{ scale: 0.94, opacity: 0.7 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ duration: 0.16 }}
                        className="mt-1 text-sm sm:text-base font-black text-slate-900 dark:text-white tabular-nums"
                      >
                        {stat.value}
                      </motion.p>
                    </motion.div>
                  ))}
                </div>

                {/* Duration, Intensity & Goal */}
                <div className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-slate-50/60 dark:bg-zinc-900/40 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-300">
                      <Clock size={14} className="text-indigo-500" />
                      Duration (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      value={duration}
                      onChange={(e) => setDuration(Math.max(1, Number(e.target.value) || 45))}
                      className="w-20 h-8 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-center text-xs font-black text-slate-900 dark:text-white outline-none focus:border-indigo-500 tabular-nums"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-slate-600 dark:text-zinc-300">Intensity</span>
                    <div className="flex gap-1 bg-white dark:bg-zinc-900 p-0.5 rounded-lg border border-slate-200 dark:border-zinc-700">
                      {(['low', 'medium', 'high'] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setIntensity(lvl)}
                          className={`relative px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded-md transition-colors ${
                            intensity === lvl
                              ? lvl === 'high'
                                ? 'bg-rose-500 text-white shadow-sm'
                                : lvl === 'medium'
                                ? 'bg-orange-500 text-white shadow-sm'
                                : 'bg-emerald-500 text-white shadow-sm'
                              : 'text-slate-500 dark:text-zinc-400 hover:text-slate-700 dark:hover:text-zinc-200'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-slate-600 dark:text-zinc-300">Goal</span>
                    <select
                      value={goal}
                      onChange={(e) => setGoal(e.target.value as 'weight-loss' | 'maintain' | 'weight-gain')}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-bold text-slate-800 dark:text-zinc-100 outline-none focus:border-indigo-500"
                    >
                      <option value="weight-loss">Fat Loss</option>
                      <option value="maintain">Strength / Maintain</option>
                      <option value="weight-gain">Muscle Gain</option>
                    </select>
                  </div>
                </div>

                {/* Exercise Cards */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-black uppercase tracking-widest text-slate-400 dark:text-zinc-500">
                      Exercises & Progressive Overload
                    </h4>
                    <button
                      type="button"
                      onClick={addExercise}
                      className="inline-flex items-center gap-1 text-xs font-black text-orange-600 dark:text-orange-400 hover:brightness-110 transition"
                    >
                      <Plus size={14} /> Add Exercise
                    </button>
                  </div>

                  <AnimatePresence initial={false}>
                    {exercises.map((exercise, exIdx) => {
                      const progression = exercise.name.trim()
                        ? calculateProgression(exercise.name, selectedDate)
                        : null;

                      return (
                        <motion.div
                          key={exIdx}
                          layout
                          initial={{ opacity: 0, y: 12, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.95, height: 0 }}
                          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                          className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-3.5 space-y-3 shadow-xs"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={exercise.name}
                              onChange={(e) => updateExerciseName(exIdx, e.target.value)}
                              placeholder="Exercise name (e.g. Bench Press)"
                              className="flex-1 min-w-0 bg-slate-50 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-zinc-700/80 rounded-xl h-9 px-3 text-xs sm:text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-orange-500"
                            />
                            {exercises.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeExercise(exIdx)}
                                aria-label="Remove exercise"
                                className="p-2 text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 transition-colors"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>

                          {/* Progressive Overload / Safety Deload Pill */}
                          {progression && (
                            <div
                              className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-[11px] font-semibold ${progression.badgeColor}`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                {progression.status === 'overload' ? (
                                  <ArrowUpRight size={13} className="shrink-0" />
                                ) : progression.status === 'layoff-reset' ? (
                                  <ShieldAlert size={13} className="shrink-0" />
                                ) : (
                                  <Sparkles size={13} className="shrink-0" />
                                )}
                                <span className="truncate font-bold">
                                  {progression.badgeLabel}
                                  {progression.lastWeight
                                    ? ` · Target ${progression.suggestedWeight} kg × ${progression.suggestedReps}`
                                    : ''}
                                </span>
                              </div>
                              {progression.lastWeight && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyProgressionTarget(
                                      exIdx,
                                      progression.suggestedWeight,
                                      progression.suggestedReps
                                    )
                                  }
                                  className="shrink-0 px-2 py-0.5 rounded-md bg-white/80 dark:bg-black/30 text-[10px] font-black uppercase tracking-wider hover:bg-white dark:hover:bg-black/50 transition"
                                >
                                  Apply
                                </button>
                              )}
                            </div>
                          )}

                          {/* Set Rows */}
                          <div className="space-y-1.5">
                            <div className="grid grid-cols-[28px_1fr_1fr_40px_28px] gap-2 px-1 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                              <span>Set</span>
                              <span className="text-center">Weight (kg)</span>
                              <span className="text-center">Reps</span>
                              <span className="text-center">Done</span>
                              <span />
                            </div>
                            {exercise.sets.map((set, setIdx) => (
                              <motion.div
                                key={setIdx}
                                layout
                                className={`grid grid-cols-[28px_1fr_1fr_40px_28px] gap-2 items-center rounded-xl px-1 py-1 transition-colors ${
                                  set.completed ? 'bg-emerald-50/70 dark:bg-emerald-500/10' : ''
                                }`}
                              >
                                <span className="text-xs font-black text-slate-400 dark:text-zinc-500 text-center tabular-nums">
                                  {setIdx + 1}
                                </span>
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  value={set.weight ?? 0}
                                  onChange={(e) =>
                                    updateSet(exIdx, setIdx, {
                                      weight: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="h-9 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950/70 text-center text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-orange-500 tabular-nums"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  value={set.reps ?? 0}
                                  onChange={(e) =>
                                    updateSet(exIdx, setIdx, {
                                      reps: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="h-9 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950/70 text-center text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-orange-500 tabular-nums"
                                />
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.85 }}
                                  onClick={() =>
                                    updateSet(exIdx, setIdx, { completed: !set.completed })
                                  }
                                  aria-label={`Mark set ${setIdx + 1} ${set.completed ? 'incomplete' : 'complete'}`}
                                  className={`h-9 w-9 mx-auto rounded-lg border flex items-center justify-center transition-colors ${
                                    set.completed
                                      ? 'bg-emerald-500 border-emerald-500 text-white shadow-sm shadow-emerald-500/30'
                                      : 'border-slate-300 dark:border-zinc-700 text-transparent hover:border-emerald-400'
                                  }`}
                                >
                                  <Check size={15} strokeWidth={3} />
                                </motion.button>
                                <button
                                  type="button"
                                  onClick={() => removeSet(exIdx, setIdx)}
                                  disabled={exercise.sets.length <= 1}
                                  aria-label="Remove set"
                                  className="p-1 text-slate-300 hover:text-rose-500 disabled:opacity-30 transition-colors"
                                >
                                  <X size={13} />
                                </button>
                              </motion.div>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => addSet(exIdx)}
                            className="w-full py-1.5 rounded-xl border border-dashed border-slate-200 dark:border-zinc-700 text-[11px] font-bold text-slate-500 dark:text-zinc-400 hover:border-orange-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
                          >
                            + Add Set
                          </button>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>

                {/* Optional Session Note */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-500 dark:text-zinc-400">
                    Session Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. New bench PR, felt locked in!"
                    className="w-full bg-slate-100 dark:bg-zinc-800/60 border border-transparent dark:border-zinc-700/60 rounded-xl py-2.5 px-3.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 font-medium outline-none focus:border-orange-500"
                  />
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="note-mode"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                <div className="space-y-3">
                  <label className="text-sm font-bold text-slate-900 dark:text-white">Quick Note</label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="How did this session feel?"
                    className="w-full bg-slate-100 dark:bg-zinc-800/60 border border-transparent dark:border-zinc-700/60 rounded-2xl py-3.5 px-4 text-slate-900 dark:text-white placeholder:text-slate-400 font-medium outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {['Feeling Strong', 'Easy Session', 'Needed This', 'Crushed it'].map((opt) => (
                    <motion.button
                      key={opt}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setNote(opt)}
                      className={`px-3 py-2.5 text-xs font-bold border rounded-xl transition-all ${
                        note === opt
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400 dark:border-indigo-500/50 shadow-xs'
                          : 'border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:border-slate-300 dark:hover:border-zinc-700 hover:bg-slate-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      {opt}
                    </motion.button>
                  ))}
                </div>

                {/* Optional Custom Subactivities / Metrics */}
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-slate-400 dark:text-zinc-500 uppercase tracking-widest">
                      Custom Metrics (Optional)
                    </h4>
                    <button
                      type="button"
                      onClick={addSubActivity}
                      className="text-xs font-black text-indigo-600 dark:text-indigo-400 flex items-center gap-1 hover:brightness-110"
                    >
                      <Plus size={14} /> Add Metric
                    </button>
                  </div>

                  {subActivities.map((sub, idx) => (
                    <div
                      key={idx}
                      className="flex gap-2 items-center bg-slate-50 dark:bg-zinc-800/40 p-2 rounded-xl border border-slate-200/70 dark:border-zinc-700/60"
                    >
                      <input
                        type="text"
                        placeholder="Metric name (e.g. Pages, Mins)..."
                        value={sub.name}
                        onChange={(e) => updateSubActivity(idx, 'name', e.target.value)}
                        className="flex-1 bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-700 rounded-lg text-xs font-bold text-slate-900 dark:text-white h-9 px-3 outline-none focus:border-indigo-500"
                      />
                      <input
                        type="text"
                        placeholder="Value"
                        value={sub.value ?? ''}
                        onChange={(e) => updateSubActivity(idx, 'value', e.target.value)}
                        className="w-20 bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-700 rounded-lg text-xs font-bold text-center text-indigo-600 dark:text-indigo-400 h-9 outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => removeSubActivity(idx)}
                        className="p-1.5 text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-zinc-800/80 bg-white/95 dark:bg-[#11131C]/95 backdrop-blur-md shrink-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={handleSave}
            className={`w-full text-white py-3.5 rounded-2xl flex items-center justify-center gap-2 text-sm sm:text-base font-black shadow-lg transition-all ${
              mode === 'workout'
                ? 'bg-gradient-to-r from-orange-500 to-rose-500 hover:brightness-105 shadow-orange-500/25'
                : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-600/20'
            }`}
          >
            <Save size={18} strokeWidth={2.5} />
            <span>
              {mode === 'workout'
                ? `Save Workout (${liveMetrics.totalVolumeKg.toLocaleString()} kg)`
                : 'Complete & Save'}
            </span>
          </motion.button>
          <button
            type="button"
            onClick={onCancel}
            className="w-full mt-2 py-1 text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors uppercase tracking-widest"
          >
            Cancel
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
