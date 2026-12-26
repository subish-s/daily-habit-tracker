import mongoose from 'mongoose';
import { logger } from './logger';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  listenersAttached?: boolean;
}

declare global {
  var mongoose: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongoose || { conn: null, promise: null };

if (!global.mongoose) {
  global.mongoose = cached;
}

async function connectDB() {
  const MONGODB_URI = process.env.MONGODB_URI;
  
  if (!MONGODB_URI) {
    throw new Error('Please define the MONGODB_URI environment variable inside .env.local');
  }
  
  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.listenersAttached) {
    cached.listenersAttached = true;
    mongoose.connection.on('connected', () => {
      logger.info('MongoDB connected', { service: 'mongodb', operation: 'connect' });
    });
    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected', { service: 'mongodb', operation: 'disconnect' });
    });
    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB connection error', {
        service: 'mongodb',
        operation: 'connection',
        errorCategory: 'database',
        error: err,
      });
    });
  }

  if (!cached.promise) {
    const opts: mongoose.ConnectOptions = {
      bufferCommands: false,
      maxPoolSize: 10,
      minPoolSize: 2,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      retryWrites: true,
    };

    const startedAt = Date.now();
    cached.promise = mongoose.connect(MONGODB_URI, opts).then((m) => {
      logger.info('MongoDB pool initialized', {
        service: 'mongodb',
        operation: 'init',
        durationMs: Date.now() - startedAt,
        maxPoolSize: 10,
      });
      return m;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    logger.error('MongoDB initial connection failed', {
      service: 'mongodb',
      operation: 'connect',
      errorCategory: 'database',
      error: e,
    });
    throw e;
  }

  return cached.conn;
}

export default connectDB;

