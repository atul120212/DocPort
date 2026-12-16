import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, PoolClient } from 'pg';
import { buildPgPoolConfig } from './pg-ssl';
import * as schema from './schema';

export type AppDb = NodePgDatabase<typeof schema>;

export interface RlsContext {
  userId?: string | null;
  orgId?: string | null;
  role: string;
}

@Injectable()
export class DbService implements OnModuleDestroy {
  public readonly pool: Pool;
  public readonly db: AppDb;

  constructor() {
    const connectionString =
      process.env.DATABASE_URL || 'postgresql://adf_app:adf_app_dev_password@localhost:5432/adf_db';
    this.pool = new Pool(buildPgPoolConfig(connectionString, Number(process.env.DB_POOL_MAX || 8)));
    this.db = drizzle(this.pool, { schema });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async withRlsContext<T>(
    ctx: RlsContext,
    fn: (tx: AppDb, client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL search_path TO adf, public, extensions`);
      await client.query(`SELECT set_config('app.current_role', $1, true)`, [ctx.role || 'PUBLIC']);
      await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [ctx.userId || '']);
      await client.query(`SELECT set_config('app.current_org_id', $1, true)`, [ctx.orgId || '']);

      const txDb = drizzle(client, { schema });
      const result = await fn(txDb, client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async withSystemContext<T>(fn: (tx: AppDb, client: PoolClient) => Promise<T>): Promise<T> {
    return this.withRlsContext({ role: 'SYSTEM' }, fn);
  }
}
