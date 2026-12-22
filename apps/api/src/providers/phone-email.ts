import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { normalizeIndianPhone } from '../shared';
import { z } from 'zod';

const digits = z.union([z.string(), z.number()]).transform(String);
const profile = z.object({
  user_country_code: digits.pipe(z.string().regex(/^\+?91$/)),
  user_phone_number: digits.pipe(z.string().regex(/^[6-9]\d{9}$/)),
});

export async function verifiedIndianNumber(url: string): Promise<string> {
  // Treat the callback as a bearer credential. Never log it or follow redirects.
  if (!/^https:\/\/user\.phone\.email\/user_[A-Za-z0-9_-]{10,460}\.json$/.test(url)) {
    throw new UnauthorizedException('INVALID_PHONE_VERIFICATION');
  }
  const response = await fetch(url, {
    redirect: 'error', signal: AbortSignal.timeout(6000),
  }).catch(() => { throw new ServiceUnavailableException('PHONE_EMAIL_UNAVAILABLE'); });
  if (!response.ok) throw new UnauthorizedException('INVALID_PHONE_VERIFICATION');
  const result = profile.safeParse(await response.json().catch(() => null));
  if (!result.success) {
    throw new UnauthorizedException('INVALID_PHONE_VERIFICATION');
  }
  return normalizeIndianPhone(result.data.user_phone_number);
}
