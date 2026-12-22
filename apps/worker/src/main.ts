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
import { postgresConfig } from '@adf/shared/postgres';
import { Job, Worker } from 'bullmq';
import Redis from 'ioredis';
import { Pool } from 'pg';

const whatsappDisabled = process.env.WHATSAPP_PROVIDER === 'disabled';
if (process.env.NODE_ENV === 'production' && (!process.env.REDIS_URL || !process.env.DATABASE_URL ||
    (!whatsappDisabled && (process.env.WHATSAPP_PROVIDER !== 'whatsapp_cloud' ||
      !process.env.WHATSAPP_CLOUD_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID)))) {
  throw new Error('Configure PostgreSQL and Redis. Configure WhatsApp Cloud or explicitly disable WhatsApp.');
}

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const parsedRedis = new URL(redisUrl);
const connection = {
  host: parsedRedis.hostname,
  port: Number(parsedRedis.port || 6379),
  username: decodeURIComponent(parsedRedis.username) || undefined,
  password: decodeURIComponent(parsedRedis.password) || undefined,
  db: Number(parsedRedis.pathname.slice(1) || 0),
  ...(parsedRedis.protocol === 'rediss:' ? { tls: {} } : {}),
  maxRetriesPerRequest: null,
};

const dbUrl =
  process.env.DATABASE_URL || 'postgresql://adf_app:adf_app_dev_password@localhost:5432/adf_db';
const pool = new Pool(postgresConfig(dbUrl, process.env, 'worker'));

const sweepOnly = process.env.MYDOC_LOCAL === '1' && process.env.DISABLE_QUEUES === 'true';
const cacheRedis = sweepOnly ? null : new Redis(redisUrl);

function log(level: string, msg: string, meta?: Record<string, unknown>) {
  process.stdout.write(
    `${JSON.stringify({ ts: new Date().toISOString(), level, service: 'worker', msg, ...meta })}\n`,
  );
}

async function withSystemClient<T>(fn: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL search_path TO adf, extensions, public`);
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
      const expired = await client.query(
        `UPDATE appointments SET status = 'EXPIRED', updated_at = NOW() WHERE id = $1 AND status = 'HELD'`,
        [row.id],
      );
      if (!expired.rowCount) continue;
      await client.query(
        `INSERT INTO appointment_events (appointment_id, event, note) VALUES ($1, 'EXPIRED', 'Hold expired automatically by worker')`,
        [row.id],
      );
      const dateIst = toIstDateString(new Date(row.slot_start_utc));
      await cacheRedis?.del(`slots:${row.doctor_clinic_id}:${dateIst}`);
    }
    return stale.rows.length;
  });
}

async function processReminder(job: Job<{ appointmentId: string; kind: string }>) {
  if (whatsappDisabled) return;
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
    const inserted = await client.query(
      `
      INSERT INTO notifications (user_id, recipient, channel, template, language, payload, status)
      VALUES ($1, $2, 'whatsapp', $3, 'en', $4::jsonb, 'QUEUED') RETURNING id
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
      ],
    );
    return inserted.rows[0].id as string;
  }).then(id => id ? dispatch(id) : undefined);
}

// Positional body variables must match the approved WhatsApp templates.
const fields: Record<string, string[]> = {
  booking_confirmed: ['patientName', 'doctorName', 'clinicName', 'slotTime'],
  reminder_24h: ['doctorName', 'slotTime', 'clinicName'],
  reminder_2h: ['doctorName', 'slotTime', 'clinicName'],
  review_request: ['doctorName'],
  leave_cancelled: ['slotTime', 'reason'],
};

async function dispatch(notificationId: string) {
  const claim = await withSystemClient(client => client.query(
    "UPDATE notifications SET status='SENDING', attempts=attempts+1 WHERE id=$1 AND status='QUEUED' RETURNING *",
    [notificationId],
  ));
  const row = claim.rows[0];
  if (!row) return;

  let providerId: string | null = null;
  let status = 'FAILED';
  let error: string | null = 'UNSUPPORTED_NOTIFICATION';
  if (whatsappDisabled) {
    error = 'WHATSAPP_DISABLED';
  } else if (process.env.WHATSAPP_PROVIDER !== 'whatsapp_cloud') {
    status = 'MOCK';
    error = null;
  } else if (row.channel === 'whatsapp' && Object.hasOwn(fields, row.template)) {
    try {
      const parameters = fields[row.template].map(key => ({ type: 'text', text: String(row.payload[key] ?? '') }));
      const version = process.env.WHATSAPP_GRAPH_VERSION || 'v25.0';
      const response = await fetch(`https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
        method: 'POST', signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp', to: row.recipient.replace(/^\+/, ''), type: 'template',
          template: { name: row.template, language: { code: row.language }, components: [{ type: 'body', parameters }] },
        }),
      });
      const data = await response.json() as { messages?: Array<{ id: string }> };
      providerId = response.ok ? data.messages?.[0]?.id || null : null;
      status = providerId ? 'SENT' : 'FAILED';
      error = providerId ? null : 'PROVIDER_REJECTED_' + response.status;
    } catch {
      error = 'PROVIDER_RESPONSE_UNKNOWN';
    }
  }
  await withSystemClient(client => client.query(
    `UPDATE notifications SET status=$2, provider_msg_id=$3, error_message=$4,
       sent_at=CASE WHEN $2='SENT' THEN NOW() ELSE NULL END WHERE id=$1`,
    [notificationId, status, providerId, error],
  ));
  if (error) log('error', 'Notification needs review', { notificationId, error });
}

async function start() {
  const sweepTimer = setInterval(() => {
    expireStaleHolds().catch(() => log('error', 'Could not expire stale holds'));
  }, 60_000);
  if (sweepOnly) {
    log('info', 'Local hold expiry running without Redis');
    return;
  }

  const holdWorker = new Worker(
    'hold-expiry',
    async (job) => {
      const expired = await expireStaleHolds(job.data.appointmentId);
      if (expired > 0) log('info', 'Expired stale hold(s)', { count: expired });
    },
    { connection },
  );

  const reminderWorker = new Worker('reminders', processReminder, { connection });
  const messagingWorker = new Worker('messaging', job => dispatch(job.data.notificationId), { connection });
  const leaveWorker = new Worker(
    'leave-impact',
    async (job) => {
      log('info', 'Leave impact processed', { count: job.data.appointmentIds?.length || 0 });
    },
    { connection },
  );


  log('info', 'BullMQ workers started (hold-expiry, reminders, messaging, leave-impact)');

  const shutdown = async () => {
    clearInterval(sweepTimer);
    await Promise.all([
      holdWorker.close(),
      reminderWorker.close(),
      messagingWorker.close(),
      leaveWorker.close(),
    ]);
    await cacheRedis?.quit();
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
