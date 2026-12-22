import fs from 'node:fs';
import path from 'node:path';
import createNextIntlPlugin from 'next-intl/plugin';
import type { NextConfig } from 'next';

// Load monorepo root .env if present so `pnpm dev:web` picks up NEXT_PUBLIC_* & API_INTERNAL_URL
const rootEnvPath = path.resolve(__dirname, '../../.env');
if (!process.env.VERCEL && fs.existsSync(rootEnvPath)) {
  const lines = fs.readFileSync(rootEnvPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if ((key.startsWith('NEXT_PUBLIC_') || key === 'API_INTERNAL_URL') && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

const env = process.env;
const live = env.VERCEL_ENV === 'production';
const mode = env.NEXT_PUBLIC_DIRECTORY_MODE ||
  (live || env.NEXT_PUBLIC_API_URL || env.API_INTERNAL_URL || env.NODE_ENV === 'development' ? 'live' : 'preview');
if (!['live', 'preview'].includes(mode)) throw new Error('Invalid NEXT_PUBLIC_DIRECTORY_MODE');
if (env.VERCEL && mode === 'live') {
  for (const key of ['NEXT_PUBLIC_APP_URL', 'NEXT_PUBLIC_API_URL', 'API_INTERNAL_URL']) {
    if (key === 'API_INTERNAL_URL' && !env[key]) continue;
    let url: URL;
    try { url = new URL(env[key] || ''); } catch { throw new Error('Set a valid ' + key); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        url.pathname !== (key === 'NEXT_PUBLIC_APP_URL' ? '/' : '/api/v1')) {
      throw new Error('Check HTTPS origin and path for ' + key);
    }
  }
  if (!env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()) throw new Error('Set NEXT_PUBLIC_TURNSTILE_SITE_KEY');
}

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  distDir: env.E2E_PATIENT_AUTH === '1' ? '.next-auth-test' : '.next',
  poweredByHeader: false,
  env: { NEXT_PUBLIC_DIRECTORY_MODE: mode },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
        ...(mode === 'preview' ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []),
      ],
    }];
  },
  transpilePackages: ['@adf/shared'],
  images: {
    unoptimized: true,
    formats: ['image/webp'],
  },
};

export default withNextIntl(nextConfig);
