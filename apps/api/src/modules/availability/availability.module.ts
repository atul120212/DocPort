import { Controller, Get, Injectable, Module, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ACTIVE_SLOT_STATUSES,
  addMinutes,
  GeneratedSlot,
  generateSlotsForDay,
  toIstDateString,
} from '../../shared';
import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { Public } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import {
  appointments,
  availabilityExceptions,
  availabilityRules,
  doctorClinics,
  doctors,
} from '../../db/schema';
import { RedisService } from '../../providers/redis.service';

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly dbService: DbService,
    private readonly redis: RedisService,
  ) {}

  async getSlotsForDoctorClinic(
    doctorClinicId: string,
    dateIst: string,
    nowUtc = new Date(),
  ): Promise<GeneratedSlot[]> {
    const cacheKey = `slots:${doctorClinicId}:${dateIst}`;
    const cached = await this.redis.getJson<GeneratedSlot[]>(cacheKey);
    if (cached) {
      return cached;
    }

    const slots = await this.dbService.withSystemContext(async (tx) => {
      const [dc] = await tx
        .select()
        .from(doctorClinics)
        .where(and(eq(doctorClinics.id, doctorClinicId), eq(doctorClinics.isActive, true)))
        .limit(1);
      if (!dc) throw new NotFoundException('DOCTOR_CLINIC_NOT_FOUND');

      const [doc] = await tx
        .select()
        .from(doctors)
        .where(and(eq(doctors.id, dc.doctorId), eq(doctors.isActive, true)))
        .limit(1);
      if (!doc || doc.verificationStatus !== 'APPROVED') {
        return [];
      }

      const rules = await tx
        .select()
        .from(availabilityRules)
        .where(eq(availabilityRules.doctorClinicId, doctorClinicId));

      const exceptions = await tx
        .select()
        .from(availabilityExceptions)
        .where(
          and(
            eq(availabilityExceptions.doctorClinicId, doctorClinicId),
            eq(availabilityExceptions.date, dateIst),
          ),
        );

      const dayWindowStart = new Date(`${dateIst}T00:00:00Z`);
      dayWindowStart.setUTCDate(dayWindowStart.getUTCDate() - 1);
      const dayWindowEnd = new Date(`${dateIst}T23:59:59Z`);
      dayWindowEnd.setUTCDate(dayWindowEnd.getUTCDate() + 1);

      const activeAppts = await tx
        .select({
          slotStartUtc: appointments.slotStartUtc,
          slotEndUtc: appointments.slotEndUtc,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.doctorClinicId, doctorClinicId),
            inArray(appointments.status, [...ACTIVE_SLOT_STATUSES]),
            gte(appointments.slotEndUtc, dayWindowStart),
            lte(appointments.slotStartUtc, dayWindowEnd),
          ),
        );

      return generateSlotsForDay({
        dateIst,
        rules: rules.map((r) => ({
          weekday: r.weekday,
          startTime: String(r.startTime).slice(0, 5),
          endTime: String(r.endTime).slice(0, 5),
        })),
        exceptions: exceptions.map((e) => ({
          date: String(e.date),
          type: e.type as 'block' | 'extra',
          startTime: String(e.startTime).slice(0, 5),
          endTime: String(e.endTime).slice(0, 5),
        })),
        slotMinutes: dc.slotMinutes,
        bufferMinutes: dc.bufferMinutes,
        minNoticeMinutes: dc.minNoticeMinutes,
        advanceDays: dc.advanceDays,
        maxPerDay: dc.maxPerDay,
        occupied: activeAppts.map((a) => ({
          startUtc: a.slotStartUtc,
          endUtc: a.slotEndUtc,
        })),
        nowUtc,
      });
    });

    await this.redis.setJson(cacheKey, slots, 45);
    return slots;
  }

  async getNextAvailableSlot(doctorClinicId: string, nowUtc = new Date()): Promise<GeneratedSlot | null> {
    const map = await this.getNextAvailableSlotsBatch([doctorClinicId], nowUtc);
    return map.get(doctorClinicId) ?? null;
  }

  /**
   * Batches next-available-slot computation for many doctor_clinics in ONE DB transaction,
   * avoiding N+1 queries and respecting hosted DB connection pool limits (e.g. Supabase).
   */
  async getNextAvailableSlotsBatch(
    doctorClinicIds: string[],
    nowUtc = new Date(),
  ): Promise<Map<string, GeneratedSlot | null>> {
    const result = new Map<string, GeneratedSlot | null>();
    if (doctorClinicIds.length === 0) return result;

    const uniqueIds = Array.from(new Set(doctorClinicIds));
    const windowStart = new Date(nowUtc.getTime() - 24 * 60 * 60 * 1000);
    const windowEnd = addMinutes(nowUtc, 8 * 24 * 60);

    const data = await this.dbService.withSystemContext(async (tx) => {
      const dcs = await tx
        .select()
        .from(doctorClinics)
        .where(inArray(doctorClinics.id, uniqueIds));

      const rules = await tx
        .select()
        .from(availabilityRules)
        .where(inArray(availabilityRules.doctorClinicId, uniqueIds));

      const exceptions = await tx
        .select()
        .from(availabilityExceptions)
        .where(
          and(
            inArray(availabilityExceptions.doctorClinicId, uniqueIds),
            gte(availabilityExceptions.date, toIstDateString(nowUtc)),
            lte(availabilityExceptions.date, toIstDateString(windowEnd)),
          ),
        );

      const appts = await tx
        .select({
          doctorClinicId: appointments.doctorClinicId,
          slotStartUtc: appointments.slotStartUtc,
          slotEndUtc: appointments.slotEndUtc,
        })
        .from(appointments)
        .where(
          and(
            inArray(appointments.doctorClinicId, uniqueIds),
            inArray(appointments.status, [...ACTIVE_SLOT_STATUSES]),
            gte(appointments.slotEndUtc, windowStart),
            lte(appointments.slotStartUtc, windowEnd),
          ),
        );

      return { dcs, rules, exceptions, appts };
    });

    const dcMap = new Map(data.dcs.map((d) => [d.id, d]));
    const rulesByDc = new Map<string, typeof data.rules>();
    for (const r of data.rules) {
      const arr = rulesByDc.get(r.doctorClinicId) || [];
      arr.push(r);
      rulesByDc.set(r.doctorClinicId, arr);
    }
    const excByDc = new Map<string, typeof data.exceptions>();
    for (const e of data.exceptions) {
      const arr = excByDc.get(e.doctorClinicId) || [];
      arr.push(e);
      excByDc.set(e.doctorClinicId, arr);
    }
    const apptsByDc = new Map<string, typeof data.appts>();
    for (const a of data.appts) {
      const arr = apptsByDc.get(a.doctorClinicId) || [];
      arr.push(a);
      apptsByDc.set(a.doctorClinicId, arr);
    }

    for (const dcId of uniqueIds) {
      const dc = dcMap.get(dcId);
      if (!dc) {
        result.set(dcId, null);
        continue;
      }
      const dcRules = (rulesByDc.get(dcId) || []).map((r) => ({
        weekday: r.weekday,
        startTime: String(r.startTime).slice(0, 5),
        endTime: String(r.endTime).slice(0, 5),
      }));
      const dcExceptions = (excByDc.get(dcId) || []).map((e) => ({
        date: String(e.date),
        type: e.type as 'block' | 'extra',
        startTime: String(e.startTime).slice(0, 5),
        endTime: String(e.endTime).slice(0, 5),
      }));
      const dcOccupied = (apptsByDc.get(dcId) || []).map((a) => ({
        startUtc: a.slotStartUtc,
        endUtc: a.slotEndUtc,
      }));

      let found: GeneratedSlot | null = null;
      for (let offset = 0; offset < 7; offset++) {
        const dateIst = toIstDateString(addMinutes(nowUtc, offset * 24 * 60));
        const slots = generateSlotsForDay({
          dateIst,
          rules: dcRules,
          exceptions: dcExceptions,
          slotMinutes: dc.slotMinutes,
          bufferMinutes: dc.bufferMinutes,
          minNoticeMinutes: dc.minNoticeMinutes,
          advanceDays: dc.advanceDays,
          maxPerDay: dc.maxPerDay,
          occupied: dcOccupied,
          nowUtc,
        });
        const first = slots.find((s) => s.available);
        if (first) {
          found = first;
          break;
        }
      }
      result.set(dcId, found);
    }

    return result;
  }

  async invalidateSlotCache(doctorClinicId: string, dateIst?: string): Promise<void> {
    if (dateIst) {
      await this.redis.delPattern(`slots:${doctorClinicId}:${dateIst}`);
    } else {
      await this.redis.delPattern(`slots:${doctorClinicId}:*`);
    }
  }
}

@ApiTags('Availability')
@Controller('doctors')
export class AvailabilityController {
  constructor(
    private readonly availabilityService: AvailabilityService,
    private readonly dbService: DbService,
  ) {}

  @Public()
  @Get(':id/slots')
  async getDoctorSlots(
    @Param('id') doctorId: string,
    @Query('date') date?: string,
    @Query('doctorClinicId') doctorClinicId?: string,
  ) {
    const dateIst = date || toIstDateString(new Date());
    let targetDcId = doctorClinicId;

    if (!targetDcId) {
      const dc = await this.dbService.withSystemContext(async (tx) => {
        const rows = await tx
          .select()
          .from(doctorClinics)
          .where(and(eq(doctorClinics.doctorId, doctorId), eq(doctorClinics.isActive, true)))
          .limit(1);
        return rows[0];
      });
      if (!dc) throw new NotFoundException('DOCTOR_CLINIC_NOT_FOUND');
      targetDcId = dc.id;
    }

    const slots = await this.availabilityService.getSlotsForDoctorClinic(targetDcId, dateIst);
    return { doctorId, doctorClinicId: targetDcId, dateIst, slots };
  }
}

@Module({
  controllers: [AvailabilityController],
  providers: [AvailabilityService],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}
