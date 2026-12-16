import type { PoolConfig } from 'pg';

export function buildPgPoolConfig(connectionString: string, max = 20): PoolConfig {
  const isSupabaseOrSsl =
    process.env.DB_SSL === 'true' ||
    connectionString.includes('supabase.co') ||
    connectionString.includes('supabase.com') ||
    connectionString.includes('sslmode=require');

  return {
    connectionString,
    max,
    idleTimeoutMillis: 30000,
    ...(isSupabaseOrSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}
