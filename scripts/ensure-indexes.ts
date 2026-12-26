/**
 * Safe, idempotent MongoDB index creation script.
 * Never drops collections, documents, or existing indexes.
 *
 * Usage: npx tsx scripts/ensure-indexes.ts
 */
import mongoose from 'mongoose';
import connectDB from '../lib/mongodb';
import Admin from '../lib/models/Admin';
import AdminSession from '../lib/models/AdminSession';
import AuditLog from '../lib/models/AuditLog';
import BootstrapLock from '../lib/models/BootstrapLock';
import DailyLog from '../lib/models/DailyLog';
import Habit from '../lib/models/Habit';
import MessageLog from '../lib/models/MessageLog';
import Preset from '../lib/models/Preset';
import ReminderLog from '../lib/models/ReminderLog';
import Template from '../lib/models/Template';
import User from '../lib/models/User';
import UserSession from '../lib/models/UserSession';
import WeeklyAnalytics from '../lib/models/WeeklyAnalytics';
import WhatsAppPoll from '../lib/models/WhatsAppPoll';
import WhatsAppSession from '../lib/models/WhatsAppSession';
import WhatsAppTask from '../lib/models/WhatsAppTask';
import WhatsAppVerification from '../lib/models/WhatsAppVerification';

const MODELS = [
  Admin,
  AdminSession,
  AuditLog,
  BootstrapLock,
  DailyLog,
  Habit,
  MessageLog,
  Preset,
  ReminderLog,
  Template,
  User,
  UserSession,
  WeeklyAnalytics,
  WhatsAppPoll,
  WhatsAppSession,
  WhatsAppTask,
  WhatsAppVerification,
];

async function main() {
  await connectDB();

  for (const model of MODELS) {
    const existing = await model.collection.indexes().catch(() => []);
    await model.createIndexes();
    const after = await model.collection.indexes();
    console.log(
      `[ensure-indexes] ${model.modelName}: ${existing.length} -> ${after.length} indexes`
    );
  }

  await mongoose.disconnect();
  console.log('[ensure-indexes] Complete.');
}

main().catch((err) => {
  console.error('[ensure-indexes] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
