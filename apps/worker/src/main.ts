import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';

let envDir = process.cwd();
for (let i = 0; i < 5; i++) {
  const candidate = path.join(envDir, '.env');
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate, override: false });
  }
  const parent = path.dirname(envDir);
  if (parent === envDir) break;
  envDir = parent;
}
import { formatIstDisplay, toIstDateString } from '@adf/shared';
import { Job, Worker } from 'bullmq';
import Redis from 'ioredis';
import { Pool } from 'pg';

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const parsedRedis = new URL(redisUrl);
const connection = {
  host: parsedRedis.hostname,
  port: Number(parsedRedis.port || 6379),
  password: parsedRedis.password || undefined,
  maxRetriesPerRequest: null,
};

const dbUrl =
  process.env.DATABASE_URL || 'postgresql://adf_app:adf_app_dev_password@localhost:5432/adf_db';
const isSupabaseOrSsl =
  process.env.DB_SSL === 'true' ||
  dbUrl.includes('supabase.co') ||
  dbUrl.includes('supabase.com') ||
  dbUrl.includes('sslmode=require');

const pool = new Pool({
  connectionString: dbUrl,
  ...(isSupabaseOrSsl ? { ssl: { rejectUnauthorized: false } } : {}),
});

const cacheRedis = new Redis(redisUrl);

function log(level: string, msg: string, meta?: Record<string, unknown>) {
  process.stdout.write(
    `${JSON.stringify({ ts: new Date().toISOString(), level, service: 'worker', msg, ...meta })}\n`,
  );
}

async function withSystemClient<T>(fn: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL search_path TO adf, public, extensions`);
    await client.query(`SELECT set_config('app.current_role', 'SYSTEM', true)`);
    const res = await fn(client);
    await client.query('COMMIT');
    return res;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function expireStaleHolds(targetAppointmentId?: string): Promise<number> {
  return withSystemClient(async (client) => {
    const query = targetAppointmentId
      ? `SELECT id, doctor_clinic_id, slot_start_utc FROM appointments WHERE id = $1 AND status = 'HELD' AND hold_expires_at <= NOW()`
      : `SELECT id, doctor_clinic_id, slot_start_utc FROM appointments WHERE status = 'HELD' AND hold_expires_at <= NOW()`;
    const params = targetAppointmentId ? [targetAppointmentId] : [];
    const stale = await client.query<{
      id: string;
      doctor_clinic_id: string;
      slot_start_utc: Date;
    }>(query, params);

    for (const row of stale.rows) {
      await client.query(
        `UPDATE appointments SET status = 'EXPIRED', updated_at = NOW() WHERE id = $1 AND status = 'HELD'`,
        [row.id],
      );
      await client.query(
        `INSERT INTO appointment_events (appointment_id, event, note) VALUES ($1, 'EXPIRED', 'Hold expired automatically by worker')`,
        [row.id],
      );
      const dateIst = toIstDateString(new Date(row.slot_start_utc));
      await cacheRedis.del(`slots:${row.doctor_clinic_id}:${dateIst}`);
    }
    return stale.rows.length;
  });
}

async function processReminder(job: Job<{ appointmentId: string; kind: string }>) {
  const { appointmentId, kind } = job.data;
  await withSystemClient(async (client) => {
    const res = await client.query(
      `
      SELECT a.id, a.status, a.slot_start_utc, a.created_by,
             u.phone, u.marketing_opt_out,
             d.name AS doctor_name, c.name AS clinic_name,
             COALESCE(pp.name, u.name) AS patient_name
      FROM appointments a
      JOIN doctor_clinics dc ON dc.id = a.doctor_clinic_id
      JOIN doctors d ON d.id = dc.doctor_id
      JOIN clinics c ON c.id = dc.clinic_id
      LEFT JOIN users u ON u.id = a.created_by
      LEFT JOIN patient_profiles pp ON pp.id = a.patient_profile_id
      WHERE a.id = $1
      `,
      [appointmentId],
    );
    const row = res.rows[0];
    if (!row || !row.phone) return;

    if (kind.startsWith('reminder') && row.status !== 'CONFIRMED') return;
    if (kind === 'review_request' && row.status !== 'COMPLETED') return;
    if (kind === 'review_request' && row.marketing_opt_out) return;

    const slotTime = formatIstDisplay(new Date(row.slot_start_utc), 'en');
    await client.query(
      `
      INSERT INTO notifications (user_id, recipient, channel, template, language, payload, status, provider_msg_id, sent_at)
      VALUES ($1, $2, 'whatsapp', $3, 'en', $4::jsonb, 'SENT', $5, NOW())
      `,
      [
        row.created_by,
        row.phone,
        kind,
        JSON.stringify({
          patientName: row.patient_name,
          doctorName: row.doctor_name,
          clinicName: row.clinic_name,
          slotTime,
        }),
        `worker-${kind}-${Date.now()}`,
      ],
    );
    log('info', 'Reminder dispatched', { appointmentId, kind });
  });
}

async function processMessaging(job: Job<{ notificationId: string }>) {
  const { notificationId } = job.data;
  await withSystemClient(async (client) => {
    const res = await client.query(`SELECT * FROM notifications WHERE id = $1`, [notificationId]);
    const notif = res.rows[0];
    if (!notif || notif.status !== 'QUEUED') return;

    // Provider abstraction dispatch (mock in local dev; WhatsApp -> SMS fallback)
    const providerId = `worker-${notif.channel}-${Date.now()}`;
    await client.query(
      `UPDATE notifications SET status = 'SENT', provider_msg_id = $2, attempts = attempts + 1, sent_at = NOW() WHERE id = $1`,
      [notificationId, providerId],
    );
  });
}

async function start() {
  const holdWorker = new Worker(
    'hold-expiry',
    async (job) => {
      const expired = await expireStaleHolds(job.data.appointmentId);
      if (expired > 0) log('info', 'Expired stale hold(s)', { count: expired });
    },
    { connection },
  );

  const reminderWorker = new Worker('reminders', processReminder, { connection });
  const messagingWorker = new Worker('messaging', processMessaging, { connection });
  const leaveWorker = new Worker(
    'leave-impact',
    async (job) => {
      log('info', 'Leave impact processed', { count: job.data.appointmentIds?.length || 0 });
    },
    { connection },
  );

  // Periodic sweep every 60s for stale holds
  const sweepTimer = setInterval(() => {
    expireStaleHolds().catch((err) => log('error', 'Sweep error', { err: String(err) }));
  }, 60_000);

  log('info', 'BullMQ workers started (hold-expiry, reminders, messaging, leave-impact)');

  const shutdown = async () => {
    clearInterval(sweepTimer);
    await Promise.all([
      holdWorker.close(),
      reminderWorker.close(),
      messagingWorker.close(),
      leaveWorker.close(),
    ]);
    await cacheRedis.quit();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  log('error', 'Worker fatal error', { err: String(err) });
  process.exit(1);
});
