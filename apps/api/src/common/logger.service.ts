import { LoggerService } from '@nestjs/common';

const PII_KEYS = new Set([
  'phone',
  'email',
  'password',
  'passwordhash',
  'otp',
  'userjsonurl',
  'user_json_url',
  'token',
  'turnstiletoken',
  'access_token',
  'refresh_token',
  'accesstoken',
  'refreshtoken',
  'holdtoken',
  'totpcode',
  'patientname',
  'dob',
  'authorization',
]);

export function redactPii(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redactPii);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (PII_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactPii(v);
      }
    }
    return out;
  }
  return value;
}

export class PiiSafeJsonLogger implements LoggerService {
  private write(level: string, message: unknown, context?: string, meta?: unknown) {
    const entry = {
      ts: new Date().toISOString(),
      level,
      context: context || 'App',
      msg: typeof message === 'string' ? message : redactPii(message),
      ...(meta !== undefined ? { meta: redactPii(meta) } : {}),
    };
    process.stdout.write(`${JSON.stringify(entry)}\n`);
  }

  log(message: unknown, context?: string) {
    this.write('info', message, context);
  }
  error(message: unknown, trace?: string, context?: string) {
    this.write('error', message, context, trace ? { trace: trace.slice(0, 400) } : undefined);
  }
  warn(message: unknown, context?: string) {
    this.write('warn', message, context);
  }
  debug(message: unknown, context?: string) {
    if (process.env.NODE_ENV !== 'production') {
      this.write('debug', message, context);
    }
  }
  verbose(message: unknown, context?: string) {
    if (process.env.NODE_ENV !== 'production') {
      this.write('verbose', message, context);
    }
  }
}
