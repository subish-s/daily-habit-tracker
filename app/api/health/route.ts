import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectDB from '@/lib/mongodb';
import { getRequestId, logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Lightweight public liveness/readiness endpoint for load balancers and PM2.
 * Intentionally reveals no credentials, counts, stack traces, or internal config.
 */
export async function GET(request: Request) {
  const startedAt = Date.now();
  const requestId = getRequestId(request);
  try {
    await connectDB();
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Database handle unavailable');
    }
    await db.admin().ping();

    return NextResponse.json(
      {
        status: 'ok',
        db: 'connected',
        uptimeSeconds: Math.floor(process.uptime()),
        latencyMs: Date.now() - startedAt,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store', 'x-request-id': requestId } }
    );
  } catch (err) {
    logger.error('Health check failed', {
      service: 'health',
      operation: 'GET',
      requestId,
      errorCategory: 'database',
      error: err,
    });
    return NextResponse.json(
      {
        status: 'degraded',
        db: 'disconnected',
        uptimeSeconds: Math.floor(process.uptime()),
      },
      { status: 503, headers: { 'Cache-Control': 'no-store', 'x-request-id': requestId } }
    );
  }
}
