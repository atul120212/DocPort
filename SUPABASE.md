# Supabase PostgreSQL setup

MyDoc uses the Supabase PostgreSQL database through NestJS, node-postgres and Drizzle. Keep the existing authentication flow. The browser calls the API and needs no database credentials, Supabase service key or Supabase Auth configuration. Keep `adf` outside the Data API exposed schemas. Its policies rely on transaction-local application context set by trusted backend code.

## Connection settings

Use the exact host and project reference from the Supabase dashboard **Connect** panel. Use separate credentials per environment. URL-encode the password component once. These examples are for the shared pooler.

| Process | Environment variable | Example |
| --- | --- | --- |
| Migration job only | DATABASE_MIGRATION_URL | `postgresql://postgres.PROJECT_REF:OWNER_PASSWORD@POOLER_HOST:5432/postgres` |
| Vercel NestJS API | DATABASE_URL | `postgresql://adf_app.PROJECT_REF:APP_PASSWORD@POOLER_HOST:6543/postgres` |
| Persistent worker | DATABASE_URL | `postgresql://adf_app.PROJECT_REF:APP_PASSWORD@POOLER_HOST:5432/postgres` |

The API uses transaction pooling and unnamed queries. The worker uses session pooling. A direct migration URL on an IPv6-capable network can use `postgresql://postgres:OWNER_PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres`. Do not put the owner URL in Vercel, the worker, or any NEXT_PUBLIC variable.

Set DB_SSL=true. Supabase connections always verify the certificate and hostname. The bundled Supabase Root 2021 CA expires April 26, 2031. For a different issuer or certificate rotation, download the correct certificate from the project's Database Settings and set DB_SSL_CA to the PEM contents, with real newlines or literal backslash-n separators. Only the listed Supabase hosts use the bundled certificate. Use a plain connection URL without SSL parameters. Pool limits default to 2 per API instance and 4 per worker. Tune DB_POOL_MAX for the project's connection budget and instance count.

## Existing project or new database

1. Back up the database and test on an isolated copy. The application tracks its own SQL files in `adf._migrations`. Use this runner consistently instead of also applying these files through the Supabase migration history. The baseline creates the schema and required extensions if absent. It preserves existing locations in adf, extensions or public.
2. From the repository root run `pnpm install --frozen-lockfile` and `pnpm --filter @adf/shared build`. In a trusted migration shell, set DATABASE_MIGRATION_URL and run `pnpm db:migrate`. A database already tracking 0001 only needs the pending changes. Migration 0002 fixes the recursive profile/appointment policy, limits access to the ownership lookup and removes runtime access to migration history. Migration 0003 adds the private patient identity mapping for [Google and email sign-in](DEPLOYMENT.md#supabase-patient-sign-in-and-resend). Run as the same owner that created the tables. Do not rerun the baseline manually or run db:seed on this project.
3. Check the existing adf_app role with your database administrator. On new installs it is created as NOLOGIN. If it was created by an older build, rotate the old password before launch. From an interactive owner **psql** session set a fresh password using `\password adf_app`, then enable login with `ALTER ROLE adf_app LOGIN;` if needed. Use a unique strong password stored in a secrets manager. Coordinate any rotation with existing clients. Ensure the role does not own application tables and has neither superuser nor BYPASSRLS privileges.
4. Set DATABASE_URL to the restricted URL in API and worker environments. Check each URL using `pnpm db:check` from a shell with that runtime URL. The command uses a read-only transaction, checks role and policy metadata, and returns a nonzero exit status for missing prerequisites. Never grant the browser or anonymous users direct access to the schema.
5. Deploy the backend and worker, verify `/api/v1/health` and test appointment workflows in staging before enabling live booking. See [deployment steps](DEPLOYMENT.md).

## Verification

- `pnpm test:unit` covers connection settings, role restrictions and URL handling.
- On a disposable migrated database only, use an owner session to run `psql -X -v ON_ERROR_STOP=1 -f apps/api/test/supabase-rls.sql`. The SQL creates synthetic records, checks patient and clinic isolation as adf_app and rolls back.
- The existing integration suite creates demo data and deliberately tests audit deletion. Never point it at a live database. Supabase demo seeding is blocked unless ALLOW_SUPABASE_DEMO_SEED=true in a non-production environment.

References include [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) and [SSL verification](https://supabase.com/docs/guides/platform/ssl-enforcement).
