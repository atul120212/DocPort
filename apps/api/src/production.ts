import { publicAuthConfig } from './providers/supabase';
import { smsSettings } from './providers/sms';

export function validateProduction(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== 'production' && !env.VERCEL) return;
  const invalid = new Set<string>();
  const mobile = env.OTP_PROVIDER || 'disabled';
  const supabase = Boolean(env.SUPABASE_URL || env.SUPABASE_PUBLISHABLE_KEY || mobile === 'disabled');
  if (supabase && !publicAuthConfig(env)) invalid.add('SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY');
  if (supabase && env.EMAIL_PROVIDER !== 'resend') invalid.add('EMAIL_PROVIDER');
  if (supabase || env.EMAIL_PROVIDER === 'resend') {
    if (!/^re_[\w-]+$/.test(env.RESEND_API_KEY || '')) invalid.add('RESEND_API_KEY');
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.EMAIL_FROM || '')) invalid.add('EMAIL_FROM');
  }
  for (const key of ['DATABASE_URL', 'REDIS_URL', 'TURNSTILE_SECRET_KEY',
    ...smsSettings(env, invalid),
    'JWT_ACCESS_SECRET', 'DATA_ENCRYPTION_KEY', 'CORS_ORIGINS']) {
    if (!env[key]?.trim() || /change-me|your[-_]|dev_password/i.test(env[key]!)) invalid.add(key);
  }
  for (const key of ['JWT_ACCESS_SECRET', 'DATA_ENCRYPTION_KEY']) {
    if ((env[key]?.length ?? 0) < 32) invalid.add(key);
  }
  if (env.JWT_ACCESS_SECRET === env.DATA_ENCRYPTION_KEY) invalid.add('DATA_ENCRYPTION_KEY');
  if (env.TURNSTILE_PROVIDER !== 'cloudflare') invalid.add('TURNSTILE_PROVIDER');
  for (const name of ['DISABLE_REDIS', 'DISABLE_QUEUES', 'FIXED_MOCK_OTP']) {
    if (env[name] && env[name] !== 'false') invalid.add(name);
  }
  for (const [key, protocols] of [['DATABASE_URL', ['postgres:', 'postgresql:']], ['REDIS_URL', ['redis:', 'rediss:']]] as const) {
    try {
      const url = new URL(env[key] || '');
      if (!protocols.some(p => p === url.protocol) || !url.hostname) invalid.add(key);
    } catch { invalid.add(key); }
  }
  if (env.SYNC_NOTIFICATIONS === 'true') invalid.add('SYNC_NOTIFICATIONS');
  for (const origin of (env.CORS_ORIGINS || '').split(',')) {
    try {
      const url = new URL(origin.trim());
      if (url.protocol !== 'https:' || url.origin !== origin.trim() || origin.includes('*')) invalid.add('CORS_ORIGINS');
    } catch { invalid.add('CORS_ORIGINS'); }
  }
  if (invalid.size) throw new Error('Check production configuration: ' + [...invalid].join(', '));
}
