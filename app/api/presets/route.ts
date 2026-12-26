import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import Preset from '@/lib/models/Preset';
import Habit from '@/lib/models/Habit';
import { requireAuth } from '@/lib/middleware';
import { initPresets } from '@/lib/db-init';
import { getRequestId, logger } from '@/lib/logger';
import mongoose from 'mongoose';

export async function GET(request: NextRequest) {
  const requestId = getRequestId(request);
  try {
    await connectDB();
    await initPresets();

    const type = new URL(request.url).searchParams.get('type');
    const query = type ? { type } : {};
    const presets = await Preset.find(query).lean();

    type PresetLean = {
      _id: mongoose.Types.ObjectId;
      name: string;
      description?: string;
      type: string;
      category?: string;
      structure: any;
    };
    const typedPresets = presets as unknown as PresetLean[];

    const displayNameMap: Record<string, string> = {
      weekday: 'Weekday Routine',
      sunday: 'Sunday Routine',
      gym: 'Gym Workout Plan',
      diet: 'Diet Guidelines',
      'morning-productivity': 'Morning Productivity',
      'evening-winddown': 'Evening Wind-Down',
      'study-learning': 'Study & Learning',
      'weight-loss': 'Weight Loss Plan',
      'mental-health': 'Mental Health & Wellness',
      'lean-bulk': 'Lean Bulk Diet',
    };

    const formattedPresets = typedPresets.map((p) => ({
      id: p._id.toString(),
      _id: p._id.toString(),
      name: displayNameMap[p.type] || p.name,
      originalName: p.name,
      description: p.description || '',
      category: p.category || 'Fitness',
      type: p.type,
      structure: p.structure,
    }));

    return NextResponse.json({ presets: formattedPresets });
  } catch (error: unknown) {
    logger.error('Failed to fetch presets', {
      service: 'presets-api',
      operation: 'GET',
      requestId,
      errorCategory: 'database',
      error,
    });
    return NextResponse.json({ error: 'Failed to fetch presets' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const requestId = getRequestId(request);
  try {
    await connectDB();
    const userId = requireAuth(request);
    const { presetId } = await request.json();

    if (!presetId || !mongoose.isValidObjectId(presetId)) {
      return NextResponse.json({ error: 'Valid Preset ID is required' }, { status: 400 });
    }

    const preset = await Preset.findById(presetId).lean() as unknown as {
      _id: mongoose.Types.ObjectId;
      name: string;
      structure?: { habits?: Array<Record<string, any>> };
    } | null;

    if (!preset) {
      return NextResponse.json({ error: 'Preset not found' }, { status: 404 });
    }

    const templates = Array.isArray(preset.structure?.habits) ? preset.structure!.habits! : [];
    if (templates.length === 0) {
      return NextResponse.json({ error: 'Preset contains no habits' }, { status: 400 });
    }

    const userIdObj = new mongoose.Types.ObjectId(userId);
    const [existingHabits, lastHabit] = await Promise.all([
      Habit.find({ userId: userIdObj }).select('name').lean() as unknown as Promise<Array<{ name: string }>>,
      Habit.findOne({ userId: userIdObj }).sort({ order: -1 }).select('order').lean() as unknown as Promise<{ order?: number } | null>,
    ]);

    const existingNames = new Set(existingHabits.map((h) => h.name.trim().toLowerCase()));
    let nextOrder = typeof lastHabit?.order === 'number' ? lastHabit.order + 1 : 0;

    const createdHabits: string[] = [];
    let skippedDuplicates = 0;

    for (const habitTemplate of templates) {
      const name = String(habitTemplate.name || '').trim();
      if (!name) continue;
      if (existingNames.has(name.toLowerCase())) {
        skippedDuplicates += 1;
        continue;
      }

      const habit = await Habit.create({
        userId: userIdObj,
        name,
        category: habitTemplate.category || 'Other',
        type: habitTemplate.type || 'single-step',
        steps: Array.isArray(habitTemplate.steps) ? habitTemplate.steps : [],
        order: nextOrder++,
        targetPerDay: habitTemplate.targetPerDay || 1,
        schedule: habitTemplate.schedule || { weekdays: true, weekends: true },
        description: habitTemplate.description || '',
        descriptionEnabled: habitTemplate.descriptionEnabled ?? Boolean(habitTemplate.description),
        advancedMode: Boolean(habitTemplate.advancedMode),
        subActivities: Array.isArray(habitTemplate.subActivities) ? habitTemplate.subActivities : [],
        reminderEnabled: Boolean(habitTemplate.reminderEnabled),
        reminderTime: habitTemplate.reminderTime || '08:00',
      });

      existingNames.add(name.toLowerCase());
      createdHabits.push(habit._id.toString());
    }

    logger.info('Preset applied', {
      service: 'presets-api',
      operation: 'POST',
      requestId,
      presetId: preset._id.toString(),
      createdCount: createdHabits.length,
      skippedDuplicates,
    });

    return NextResponse.json(
      { success: true, habitIds: createdHabits, skippedDuplicates },
      { status: 201 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    if (message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    logger.error('Failed to apply preset', {
      service: 'presets-api',
      operation: 'POST',
      requestId,
      errorCategory: 'database',
      error,
    });
    return NextResponse.json({ error: 'Failed to apply preset' }, { status: 500 });
  }
}
