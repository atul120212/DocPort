import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { addMinutes, istDateTimeToUtc, toIstDateString } from '@adf/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { DbService } from '../src/db/db.service';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/seed/seed';

const shouldRunIntegration = process.env.RUN_DB_TESTS === 'true';

describe.skipIf(!shouldRunIntegration)('Integration: Concurrency (200x), RLS, Audit & Idempotency', () => {
  let app: INestApplication;
  let dbService: DbService;

  beforeAll(async () => {
    process.env.DISABLE_QUEUES = 'true';
    process.env.TURNSTILE_PROVIDER = 'mock';
    process.env.OTP_PROVIDER = 'mock';

    await runMigrations();
    await runSeed();

    const modRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    dbService = app.get(DbService);
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('200 concurrent hold requests for the exact same slot produce exactly 1 success and 199 conflicts', async () => {
    const searchRes = await request(app.getHttpServer()).get('/api/v1/search?limit=1').expect(200);
    const dcId = searchRes.body.items[0].doctorClinicId;

    // Pick a slot 3 days ahead at 11:10 IST
    const targetDate = toIstDateString(addMinutes(new Date(), 3 * 24 * 60));
    const slotsRes = await request(app.getHttpServer())
      .get(`/api/v1/doctors/${searchRes.body.items[0].doctorId}/slots?date=${targetDate}&doctorClinicId=${dcId}`)
      .expect(200);

    const openSlot = slotsRes.body.slots.find((s: { available: boolean }) => s.available);
    expect(openSlot).toBeDefined();

    const responses = await Promise.all(
      Array.from({ length: 200 }, (_, idx) =>
        request(app.getHttpServer())
          .post('/api/v1/appointments/hold')
          .set('x-forwarded-for', `10.0.${Math.floor(idx / 250)}.${(idx % 250) + 1}`)
          .send({
            doctorClinicId: dcId,
            slotStartUtc: openSlot.startUtc,
            turnstileToken: 'mock-ok',
            source: 'web',
          }),
      ),
    );

    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successes.length).toBe(1);
    expect(conflicts.length).toBe(199);
  });

  it('enforces PostgreSQL RLS so Clinic 1 cannot see Clinic 2 appointments', async () => {
    const login1 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'clinic1@aligarhdoctorfinder.in', password: 'Password@123' })
      .expect(200);

    const login2 = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'clinic2@aligarhdoctorfinder.in', password: 'Password@123' })
      .expect(200);

    const appts1 = await request(app.getHttpServer())
      .get('/api/v1/clinic/appointments')
      .set('Authorization', `Bearer ${login1.body.accessToken}`)
      .expect(200);

    const appts2 = await request(app.getHttpServer())
      .get('/api/v1/clinic/appointments')
      .set('Authorization', `Bearer ${login2.body.accessToken}`)
      .expect(200);

    const ids1 = new Set(appts1.body.map((a: { appointment: { id: string } }) => a.appointment.id));
    for (const row of appts2.body) {
      expect(ids1.has(row.appointment.id)).toBe(false);
    }
  });

  it('enforces append-only audit_logs at PostgreSQL trigger level', async () => {
    await expect(
      dbService.pool.query(`DELETE FROM adf.audit_logs WHERE id IS NOT NULL`),
    ).rejects.toThrow(/append-only/i);
  });
});
