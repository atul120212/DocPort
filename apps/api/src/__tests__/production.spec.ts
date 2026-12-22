import { describe, expect, it } from 'vitest';
import { validateProduction } from '../production';

const config = {
  NODE_ENV: 'production', DATABASE_URL: 'postgresql://db.example.org/app',
  REDIS_URL: 'rediss://redis.example.org', JWT_ACCESS_SECRET: 'a'.repeat(40),
  DATA_ENCRYPTION_KEY: 'b'.repeat(40), TURNSTILE_PROVIDER: 'cloudflare',
  TURNSTILE_SECRET_KEY: 'test', OTP_PROVIDER: 'msg91', SMS_PROVIDER: 'msg91',
  MSG91_TEMPLATE_ID: 'test', MSG91_AUTH_KEY: 'test', CORS_ORIGINS: 'https://directory.example.org',
};

describe('production settings', () => {
  it('supports email and Google without mobile credentials and requires real email settings', () => {
    const email = { ...config, OTP_PROVIDER: 'disabled', SMS_PROVIDER: 'disabled',
      MSG91_AUTH_KEY: undefined, MSG91_TEMPLATE_ID: undefined, EMAIL_PROVIDER: 'resend',
      SUPABASE_URL: 'https://sample.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
      EMAIL_FROM: 'appointments@example.org', RESEND_API_KEY: 're_test' };
    expect(() => validateProduction(email)).not.toThrow();
    expect(() => validateProduction({ ...email, OTP_PROVIDER: 'phone_email' })).not.toThrow();
    for (const key of ['RESEND_API_KEY', 'EMAIL_FROM', 'EMAIL_PROVIDER', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY']) {
      expect(() => validateProduction({ ...email, [key]: '' })).toThrow(key);
    }
  });
  it('supports Phone.Email without MSG91 and keeps mock SMS out of production', () => {
    const settings = { ...config, OTP_PROVIDER: 'phone_email', SMS_PROVIDER: 'disabled',
      MSG91_TEMPLATE_ID: undefined, MSG91_AUTH_KEY: undefined };
    expect(() => validateProduction(settings)).not.toThrow();
    expect(() => validateProduction({ ...settings, SMS_PROVIDER: 'mock' })).toThrow('SMS_PROVIDER');
    expect(() => validateProduction({ ...settings, OTP_PROVIDER: 'mock' })).toThrow('OTP_PROVIDER');
  });
  it('accepts configured services', () => expect(() => validateProduction(config)).not.toThrow());
  it.each([
    ['JWT_ACCESS_SECRET', 'short'], ['TURNSTILE_PROVIDER', 'mock'], ['SMS_PROVIDER', 'mock'],
    ['CORS_ORIGINS', 'https://*.example.org'], ['DISABLE_REDIS', 'true'], ['MSG91_AUTH_KEY', ''],
  ])('rejects invalid %s', (key, value) => {
    expect(() => validateProduction({ ...config, [key]: value })).toThrow(key);
  });
});
