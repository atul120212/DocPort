import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';

export function publicAuthConfig(env: NodeJS.ProcessEnv) {
  const url = env.SUPABASE_URL?.replace(/\/$/, '');
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  // Only publish the browser-safe key format. Never forward a legacy JWT or a secret key.
  if (!url || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) ||
      !key || !/^sb_publishable_[\w-]+$/.test(key)) return null;
  return { url, key };
}

const identity = z.object({
  id: z.string().uuid(),
  email: z.string().email().max(254).toLowerCase(),
  email_confirmed_at: z.string().datetime({ offset: true }),
  is_anonymous: z.literal(false).optional(),
  role: z.literal('authenticated'),
});

export async function verifiedSupabasePatient(token: string) {
  const config = publicAuthConfig(process.env);
  if (!config) throw new ServiceUnavailableException('SUPABASE_NOT_CONFIGURED');
  const response = await fetch(config.url + '/auth/v1/user', {
    headers: { apikey: config.key, Authorization: 'Bearer ' + token },
    redirect: 'error', signal: AbortSignal.timeout(8000),
  }).catch(() => { throw new ServiceUnavailableException('SUPABASE_UNAVAILABLE'); });
  if (!response.ok) throw new UnauthorizedException('INVALID_SUPABASE_SESSION');
  const result = identity.safeParse(await response.json().catch(() => null));
  if (!result.success) throw new UnauthorizedException('VERIFIED_EMAIL_REQUIRED');
  return result.data;
}
