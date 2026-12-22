import type { PoolConfig } from 'pg';
import { postgresConfig } from '../shared/postgres';

export function buildPgPoolConfig(
  connectionString: string, purpose: 'api' | 'migration' | 'check' = 'api',
): PoolConfig {
  return postgresConfig(connectionString, process.env, purpose);
}
