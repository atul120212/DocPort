import { describe, expect, it } from 'vitest';
import { postgresConfig } from '../postgres';

const pooler = 'postgresql://adf_app.demo:p%40ss@aws-0-test.pooler.supabase.com:6543/postgres';
const production = { NODE_ENV: 'production' };

describe('Supabase connections', () => {
  it('preserves verified TLS even when a copied URL includes sslmode', () => {
    const config = postgresConfig(pooler + '?sslmode=require', production, 'api');
    expect(config).toMatchObject({ max: 2, user: 'adf_app.demo', password: 'p@ss', port: 6543,
      ssl: { rejectUnauthorized: true, ca: expect.stringContaining('BEGIN CERTIFICATE') } });
    expect(config).not.toHaveProperty('connectionString');
  });
  it('allows an owner for migrations but rejects transaction pooling for them', () => {
    expect(() => postgresConfig(pooler, production, 'migration')).toThrow('5432');
    const url = 'postgresql://postgres:p@db.demo.supabase.co:5432/postgres';
    expect(postgresConfig(url, production, 'migration')).toMatchObject({ max: 1 });
    expect(() => postgresConfig(url, production, 'worker')).toThrow('adf_app');
  });
  it('rejects the owner on Vercel even without NODE_ENV', () => {
    expect(() => postgresConfig(pooler.replace('adf_app', 'postgres'), { VERCEL: '1' }, 'api')).toThrow('adf_app');
  });
  it('keeps local Docker compatible and rejects invalid pool sizes', () => {
    const local = 'postgresql://localhost:5432/adf_db';
    expect(postgresConfig(local, {}, 'api')).toMatchObject({ connectionString: local });
    expect(() => postgresConfig(local, { DB_POOL_MAX: '0' }, 'worker')).toThrow('DB_POOL_MAX');
  });
});
