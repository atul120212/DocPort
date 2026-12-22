import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publicAuthConfig, verifiedSupabasePatient } from '../providers/supabase';
import { ResendEmailProvider } from '../providers/messaging.provider';
import { MessagingService } from '../modules/messaging/messaging.module';
import { AuthService } from '../modules/auth/auth.service';

const request = vi.fn();
const identity = {
  id: '7a9285a0-66bb-49e5-88ed-db30ec361b70', email: 'PATIENT@example.org',
  email_confirmed_at: '2026-01-01T00:00:00Z', role: 'authenticated',
};
beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://sample.supabase.co');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_example');
  vi.stubEnv('EMAIL_PROVIDER', 'resend');
  vi.stubEnv('EMAIL_FROM', 'booking@example.org');
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('OTP_PROVIDER', 'disabled');
  vi.stubGlobal('fetch', request.mockReset());
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('Supabase patients', () => {
  it('never returns a secret key to the web app', () => {
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_secret_server');
    expect(publicAuthConfig(process.env)).toBeNull();
  });
  it('checks the token with the configured project and ignores profile claims', async () => {
    request.mockResolvedValueOnce(Response.json({ ...identity, user_metadata: { role: 'PLATFORM_ADMIN' } }));
    const patient = await verifiedSupabasePatient('session');
    expect(patient).toEqual({ ...identity, email: 'patient@example.org' });
    expect(request).toHaveBeenCalledWith('https://sample.supabase.co/auth/v1/user',
      expect.objectContaining({ headers: { apikey: 'sb_publishable_example', Authorization: 'Bearer session' } }));
  });
  it.each([{ email_confirmed_at: null }, { is_anonymous: true }, { role: 'service_role' }, { id: 'bad' }])(
    'rejects invalid identity %j', async override => {
      request.mockResolvedValueOnce(Response.json({ ...identity, ...override }));
      await expect(verifiedSupabasePatient('session')).rejects.toThrow('VERIFIED_EMAIL_REQUIRED');
    });
  it('rejects expired sessions and disabled mobile routes', async () => {
    request.mockResolvedValueOnce(new Response(null, { status: 401 }));
    const service = new AuthService({} as never, {} as never, {} as never, {} as never, {} as never);
    await expect(service.loginSupabase('expired')).rejects.toThrow('INVALID_SUPABASE_SESSION');
    await expect(service.requestOtp({} as never)).rejects.toThrow('SMS_DISABLED');
    await expect(service.verifyOtp({} as never)).rejects.toThrow('SMS_DISABLED');
    await expect(service.verifyPhoneEmail('invalid')).rejects.toThrow('PHONE_EMAIL_DISABLED');
  });
  it('refuses automatic linking to a pre-existing email', async () => {
    request.mockResolvedValueOnce(Response.json(identity));
    const tx = {
      execute: vi.fn(), select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      for: async () => [], limit: async () => [{ id: 'existing' }],
    };
    const db = { withSystemContext: (fn: (arg: unknown) => unknown) => fn(tx) };
    const service = new AuthService(db as never, {} as never, {} as never, {} as never, {} as never);
    await expect(service.loginSupabase('session')).rejects.toThrow('ACCOUNT_ALREADY_EXISTS');
  });
});

describe('Resend confirmations', () => {
  it.each([200, 429])('records the provider result for HTTP %s without throwing', async status => {
    request.mockResolvedValueOnce(Response.json({ id: 'mail-id' }, { status }));
    const tx = {
      select: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockResolvedValueOnce([{ id: 'patient', email: 'patient@example.org', slot: new Date() }]),
      insert: vi.fn().mockReturnThis(), values: vi.fn().mockReturnThis(), returning: async () => [{ id: 'notice' }],
      update: vi.fn().mockReturnThis(), set: vi.fn().mockReturnThis(),
    };
    const db = { withSystemContext: (fn: (arg: unknown) => unknown) => fn(tx) };
    const messaging = new MessagingService(db as never, {} as never, {} as never, {} as never, new ResendEmailProvider());
    await messaging.sendConfirmation('slot-id');
    const [url, init] = request.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers['Idempotency-Key']).toBe('booking-confirmed/slot-id');
    expect(JSON.parse(init.body)).toMatchObject({ to: ['patient@example.org'], text: expect.stringContaining('IST') });
    expect(tx.set).toHaveBeenCalledWith(expect.objectContaining({ status: status === 200 ? 'SENT' : 'FAILED' }));
  });
});
