import './load-env';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { isSupabaseHost } from '../shared/postgres';
import { buildPgPoolConfig } from './pg-ssl';

export async function runMigrations(connectionString?: string): Promise<void> {
  const dbUrl =
    connectionString ||
    process.env.DATABASE_MIGRATION_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@localhost:5432/adf_db';

  if (isSupabaseHost(new URL(dbUrl).hostname) && !connectionString && !process.env.DATABASE_MIGRATION_URL) {
    throw new Error('Set a separate DATABASE_MIGRATION_URL for Supabase');
  }
  const pool = new Pool(buildPgPoolConfig(dbUrl, 'migration'));
  const drizzleDir = path.resolve(__dirname, '../../drizzle');

  try {
    const files = fs
      .readdirSync(drizzleDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT pg_advisory_xact_lock(hashtext('adf.schema.migrations'))");
        await client.query('CREATE SCHEMA IF NOT EXISTS adf;');
        await client.query('SET LOCAL search_path TO adf, extensions, public;');
        await client.query(`
          CREATE TABLE IF NOT EXISTS _migrations (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        const existing = await client.query('SELECT 1 FROM adf._migrations WHERE name = $1', [file]);
        if (existing.rowCount === 0) {
          const sql = fs.readFileSync(path.join(drizzleDir, file), 'utf8');
          await client.query(sql);
          await client.query('INSERT INTO adf._migrations (name) VALUES ($1)', [file]);
          console.log(`Applied migration: ${file}`);
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log('Migrations complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
