import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../modules/auth/auth.service';
import { verifiedIndianNumber } from '../providers/phone-email';

const url = 'https://user.phone.email/user_abcxd123fgbfg43454.json';
const profile = { user_country_code: '+91', user_phone_number: '9876543210' };
const request = vi.fn();

beforeEach(() => {
  vi.stubEnv('OTP_PROVIDER', 'phone_email');
  vi.stubGlobal('fetch', request.mockReset().mockImplementation(async () => Response.json(profile)));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Phone.Email patient login', () => {
  it.each([url + '?other=true', url.replace('https:', 'http:'), url.replace('email/', 'email.example/'),
    url.replace('user_abc', '../user_abc'), url.replace('email/', 'email@localhost/')])(
    'refuses untrusted URLs before fetching %s', async (value) => {
      await expect(verifiedIndianNumber(value)).rejects.toThrow('INVALID_PHONE_VERIFICATION');
      expect(request).not.toHaveBeenCalled();
    });
  it('only accepts verified Indian mobiles and refuses redirects', async () => {
    await expect(verifiedIndianNumber(url)).resolves.toBe('+919876543210');
    expect(request).toHaveBeenCalledWith(url, expect.objectContaining({ redirect: 'error' }));
    request.mockResolvedValueOnce(Response.json({ ...profile, user_country_code: '+1' }));
    await expect(verifiedIndianNumber(url)).rejects.toThrow('INVALID_PHONE_VERIFICATION');
  });
  it('checks the block list, consumes a proof once and disables the old OTP routes', async () => {
    const check = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
    const set = vi.fn().mockResolvedValueOnce('OK').mockResolvedValueOnce(null);
    const service = new AuthService({ withSystemContext: check } as never, {} as never,
      { client: { set } } as never, {} as never, {} as never);
    const login = vi.fn().mockResolvedValue({ accessToken: 'ok' });
    Object.assign(service, { loginPatient: login, enforceOtpLimits: vi.fn() });
    await expect(service.verifyPhoneEmail(url)).rejects.toThrow('PHONE_NUMBER_BLOCKED');
    expect(set).not.toHaveBeenCalled();
    await expect(service.verifyPhoneEmail(url)).resolves.toEqual({ accessToken: 'ok' });
    await expect(service.verifyPhoneEmail(url)).rejects.toThrow('INVALID_OR_EXPIRED_OTP');
    expect(set).toHaveBeenCalledWith(expect.stringMatching(/^phone-email:used:[a-f0-9]{64}$/), '1', 'NX');
    expect(login).toHaveBeenCalledTimes(1);
    await expect(service.requestOtp({} as never)).rejects.toThrow('USE_PHONE_EMAIL');
    await expect(service.verifyOtp({} as never)).rejects.toThrow('USE_PHONE_EMAIL');
  });
});
