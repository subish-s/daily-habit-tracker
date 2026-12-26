export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'critical';

const LEVEL_RANK: Record<LogLevel, number> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  critical: 60,
};

const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'currentpassword',
  'newpassword',
  'adminpassword',
  'token',
  'refreshtoken',
  'accesstoken',
  'sessiontoken',
  'cookie',
  'set-cookie',
  'authorization',
  'secret',
  'twofactorsecret',
  'twofactorbackupcodes',
  'encryptionkey',
  'apikey',
  'setuptoken',
  'cronsecret',
  'webhooksecret',
  'privatekey',
  'email',
  'phone',
  'phonenumber',
  'whatsappnumber',
]);

function getActiveLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL || '').toLowerCase() as LogLevel;
  if (raw in LEVEL_RANK) return raw;
  return process.env.NODE_ENV === 'production' ? 'info' : 'debug';
}

function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      ...(process.env.NODE_ENV !== 'production' && value.stack
        ? { stack: value.stack.split('\n').slice(0, 6).join('\n') }
        : {}),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redact(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redact(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export interface LogContext {
  service?: string;
  operation?: string;
  requestId?: string;
  correlationId?: string;
  durationMs?: number;
  errorCategory?: string;
  error?: unknown;
  [key: string]: unknown;
}

function emit(level: LogLevel, message: string, context: LogContext = {}): void {
  const minRank = LEVEL_RANK[getActiveLevel()];
  if (LEVEL_RANK[level] < minRank) return;

  const record = {
    timestamp: new Date().toISOString(),
    level: level.toUpperCase(),
    env: process.env.NODE_ENV || 'development',
    service: context.service || 'daily-habit-tracker',
    message,
    ...(redact(context) as Record<string, unknown>),
  };

  const line =
    process.env.NODE_ENV === 'production'
      ? JSON.stringify(record)
      : `[${record.timestamp}] ${record.level} (${record.service}${context.operation ? `:${context.operation}` : ''}) ${message}${
          Object.keys(context).length ? ` ${JSON.stringify(redact(context))}` : ''
        }`;

  if (level === 'error' || level === 'critical') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  trace: (message: string, ctx?: LogContext) => emit('trace', message, ctx),
  debug: (message: string, ctx?: LogContext) => emit('debug', message, ctx),
  info: (message: string, ctx?: LogContext) => emit('info', message, ctx),
  warn: (message: string, ctx?: LogContext) => emit('warn', message, ctx),
  error: (message: string, ctx?: LogContext) => emit('error', message, ctx),
  critical: (message: string, ctx?: LogContext) => emit('critical', message, ctx),
};

export function getRequestId(request: Request): string {
  const existing =
    request.headers.get('x-request-id') || request.headers.get('x-correlation-id');
  if (existing && existing.length <= 128) return existing;
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
