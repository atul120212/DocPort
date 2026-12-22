import './load-env';
import { Pool } from 'pg';
import { isSupabaseHost } from '../shared/postgres';
import { buildPgPoolConfig } from './pg-ssl';

// No DDL, application rows, connection strings or credential values in this check.
async function check() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is missing');
  const pool = new Pool(buildPgPoolConfig(url, 'check'));
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      await client.query("SET LOCAL statement_timeout = '8s'");
      await client.query('SET LOCAL search_path TO adf, extensions, public');
      const { rows: [checks] } = await client.query(`
        SELECT
          current_user = 'adf_app' AND NOT r.rolsuper AND NOT r.rolbypassrls AS restricted_login,
          (SELECT count(*) = 4 FROM pg_extension
            WHERE extname IN ('postgis','pg_trgm','pgcrypto','btree_gist')
              AND extnamespace IN (SELECT oid FROM pg_namespace WHERE nspname IN ('adf','extensions','public'))) AS extensions,
          EXISTS (SELECT 1 FROM pg_class WHERE oid = to_regclass('adf.appointments')
            AND relrowsecurity AND relowner <> r.oid) AS appointments_rls_non_owner,
          EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('adf.appointments')
            AND conname='appointments_no_overlap' AND contype='x') AS booking_exclusion,
          EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='adf' AND tablename='appointments'
            AND policyname='appointments_rls' AND qual LIKE '%owns_patient_profile%') AS migration_0002,
          EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='adf' AND tablename='patient_auth'
            AND policyname='patient_auth_system') AS migration_0003,
          NOT EXISTS (SELECT 1 FROM pg_roles
            WHERE rolname IN ('anon','authenticated') AND has_schema_privilege(oid,'adf','USAGE')) AS private_schema
        FROM pg_roles r WHERE rolname = current_user
      `);
      console.log(isSupabaseHost(new URL(url).hostname) ? 'Supabase PostgreSQL' : 'PostgreSQL');
      for (const [name, ok] of Object.entries(checks)) {
        console.log(name, ok ? 'OK' : 'CHECK REQUIRED');
        if (!ok) process.exitCode = 1;
      }
      if (!process.exitCode) {
        await client.query('SELECT 1 FROM adf.appointments, adf.patient_profiles, adf.appointment_events LIMIT 0');
        await client.query("SELECT ST_MakePoint(0,0)::geography, similarity('clinic','clinic')");
        console.log('Policy planning and extension functions OK');
      }
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  } finally {
    await pool.end();
  }
}

check().catch((error: { code?: string }) => {
  console.error('Database check failed. Check connection, TLS, schema and role.', error.code || '');
  process.exitCode = 1;
});
