import fs from 'node:fs';
import path from 'node:path';
import createNextIntlPlugin from 'next-intl/plugin';
import type { NextConfig } from 'next';

// Load monorepo root .env if present so `pnpm dev:web` picks up NEXT_PUBLIC_* & API_INTERNAL_URL
const rootEnvPath = path.resolve(__dirname, '../../.env');
if (fs.existsSync(rootEnvPath)) {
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
    if ((key.startsWith('NEXT_PUBLIC_') || key === 'API_INTERNAL_URL') && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  transpilePackages: ['@adf/shared'],
  images: {
    unoptimized: true,
    formats: ['image/webp'],
  },
};

export default withNextIntl(nextConfig);
