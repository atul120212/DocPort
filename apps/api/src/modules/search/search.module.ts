import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  addMinutes,
  MAX_SPONSORED_RESULTS,
  MIN_RATING_REVIEW_COUNT,
  SearchDoctorsQueryDto,
  searchDoctorsQuerySchema,
  toIstDateString,
} from '../../shared';
import { sql } from 'drizzle-orm';
import { Public } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import { AvailabilityModule, AvailabilityService } from '../availability/availability.module';

@Injectable()
export class SearchService {
  constructor(
    private readonly dbService: DbService,
    private readonly availability: AvailabilityService,
  ) {}

  async searchDoctors(query: SearchDoctorsQueryDto) {
    const q = query.q?.trim() || '';
    const hasCoords = query.lat !== undefined && query.lng !== undefined;

    const rawRows = await this.dbService.withSystemContext(async (_tx, client) => {
      // 1. Expand symptom synonyms/aliases -> matching specialty_ids
      let symptomSpecialtyIds: string[] = [];
      if (q) {
        const symRes = await client.query<{ specialty_ids: string }>(
          `
          SELECT DISTINCT UNNEST(specialty_ids) AS specialty_ids
          FROM symptoms
          WHERE name_en ILIKE $1
             OR name_hi ILIKE $1
             OR EXISTS (SELECT 1 FROM UNNEST(aliases) a WHERE a ILIKE $1 OR similarity(a, $2) > 0.35)
          `,
          [`%${q}%`, q],
        );
        symptomSpecialtyIds = symRes.rows.map((r) => r.specialty_ids);
      }

      // 2. Active featured listings (limit MAX_SPONSORED_RESULTS = 2)
      const featuredRes = await client.query<{ doctor_id: string; position: number }>(
        `
        SELECT doctor_id, MIN(position) AS position
        FROM featured_listings
        WHERE start_at <= NOW() AND end_at >= NOW()
        GROUP BY doctor_id
        ORDER BY MIN(position) ASC
        LIMIT $1
        `,
        [MAX_SPONSORED_RESULTS],
      );
      const featuredMap = new Map(featuredRes.rows.map((r) => [r.doctor_id, r.position]));

      // 3. Query doctors + clinics + areas + review aggregates + PostGIS distance + trigram relevance
      const params: unknown[] = [];
      const conditions: string[] = [
        `d.is_active = TRUE`,
        `d.verification_status = 'APPROVED'`,
        `dc.is_active = TRUE`,
        `c.is_active = TRUE`,
      ];

      let distanceExpr = 'NULL::double precision';
      if (hasCoords) {
        params.push(query.lng, query.lat);
        const lngIdx = params.length - 1;
        const latIdx = params.length;
        distanceExpr = `(ST_Distance(c.geo, ST_SetSRID(ST_MakePoint($${lngIdx}, $${latIdx}), 4326)::geography) / 1000.0)`;
        if (query.maxDistanceKm) {
          params.push(query.maxDistanceKm * 1000);
          conditions.push(
            `ST_DWithin(c.geo, ST_SetSRID(ST_MakePoint($${lngIdx}, $${latIdx}), 4326)::geography, $${params.length})`,
          );
        }
      }

      let relevanceExpr = '0.0';
      if (q) {
        params.push(`%${q}%`, q, symptomSpecialtyIds);
        const likeIdx = params.length - 2;
        const rawIdx = params.length - 1;
        const symIdx = params.length;

        relevanceExpr = `(
          GREATEST(
            similarity(d.name, $${rawIdx}),
            similarity(c.name, $${rawIdx}),
            similarity(a.name_en, $${rawIdx}),
            CASE WHEN d.name ILIKE $${likeIdx} THEN 0.85 ELSE 0 END,
            CASE WHEN array_to_string(d.qualifications, ' ') ILIKE $${likeIdx} THEN 0.7 ELSE 0 END,
            CASE WHEN d.specialty_ids && $${symIdx}::uuid[] THEN 0.9 ELSE 0 END,
            CASE WHEN EXISTS (
              SELECT 1 FROM specialties sp WHERE sp.id = ANY(d.specialty_ids)
                AND (sp.name_en ILIKE $${likeIdx} OR sp.name_hi ILIKE $${likeIdx} OR sp.slug ILIKE $${likeIdx})
            ) THEN 0.95 ELSE 0 END
          )
        )`;

        conditions.push(`(
          d.name ILIKE $${likeIdx}
          OR c.name ILIKE $${likeIdx}
          OR a.name_en ILIKE $${likeIdx}
          OR a.name_hi ILIKE $${likeIdx}
          OR array_to_string(d.qualifications, ' ') ILIKE $${likeIdx}
          OR similarity(d.name, $${rawIdx}) > 0.22
          OR d.specialty_ids && $${symIdx}::uuid[]
          OR EXISTS (
            SELECT 1 FROM specialties sp WHERE sp.id = ANY(d.specialty_ids)
              AND (sp.name_en ILIKE $${likeIdx} OR sp.name_hi ILIKE $${likeIdx} OR sp.slug ILIKE $${likeIdx})
          )
        )`);
      }

      if (query.specialty) {
        params.push(query.specialty);
        conditions.push(`EXISTS (
          SELECT 1 FROM specialties sp WHERE sp.id = ANY(d.specialty_ids) AND sp.slug = $${params.length}
        )`);
      }

      if (query.area) {
        params.push(query.area);
        conditions.push(`a.slug = $${params.length}`);
      }

      if (query.minFee !== undefined) {
        params.push(query.minFee);
        conditions.push(`dc.fee >= $${params.length}`);
      }
      if (query.maxFee !== undefined) {
        params.push(query.maxFee);
        conditions.push(`dc.fee <= $${params.length}`);
      }
      if (query.minExperience !== undefined) {
        params.push(query.minExperience);
        conditions.push(`d.experience_years >= $${params.length}`);
      }
      if (query.gender) {
        params.push(query.gender);
        conditions.push(`d.gender = $${params.length}`);
      }
      if (query.language) {
        params.push(query.language);
        conditions.push(`$${params.length} = ANY(d.languages)`);
      }

      const sqlText = `
        SELECT
          d.id AS doctor_id,
          d.name AS doctor_name,
          d.slug AS doctor_slug,
          d.photo_url,
          d.gender,
          d.qualifications,
          d.experience_years,
          d.specialty_ids,
          d.languages,
          d.bio,
          d.verification_status,
          dc.id AS doctor_clinic_id,
          dc.fee,
          dc.followup_fee,
          dc.slot_minutes,
          dc.auto_accept,
          c.id AS clinic_id,
          c.name AS clinic_name,
          c.slug AS clinic_slug,
          c.address AS clinic_address,
          c.lat AS clinic_lat,
          c.lng AS clinic_lng,
          a.name_en AS area_name_en,
          a.name_hi AS area_name_hi,
          a.slug AS area_slug,
          ${distanceExpr} AS distance_km,
          ${relevanceExpr} AS text_relevance,
          COALESCE(rev.review_count, 0)::int AS review_count,
          rev.avg_rating::double precision AS avg_rating
        FROM doctors d
        JOIN doctor_clinics dc ON dc.doctor_id = d.id
        JOIN clinics c ON c.id = dc.clinic_id
        JOIN areas a ON a.id = c.area_id
        LEFT JOIN (
          SELECT doctor_id, COUNT(*) AS review_count, AVG(rating) AS avg_rating
          FROM reviews
          WHERE status = 'APPROVED'
          GROUP BY doctor_id
        ) rev ON rev.doctor_id = d.id
        WHERE ${conditions.join(' AND ')}
      `;

      const res = await client.query(sqlText, params);
      const specsRes = await client.query(`SELECT id, name_en, name_hi, slug, icon FROM specialties`);
      const specMap = new Map(specsRes.rows.map((s) => [s.id, s]));

      const rulesRes = await client.query(
        `SELECT doctor_clinic_id, weekday, start_time, end_time FROM availability_rules ORDER BY weekday, start_time`,
      );
      const rulesMap = new Map<string, Array<{ weekday: number; startTime: string; endTime: string }>>();
      for (const r of rulesRes.rows) {
        const list = rulesMap.get(r.doctor_clinic_id) || [];
        list.push({
          weekday: r.weekday,
          startTime: String(r.start_time).slice(0, 5),
          endTime: String(r.end_time).slice(0, 5),
        });
        rulesMap.set(r.doctor_clinic_id, list);
      }

      return { rows: res.rows, featuredMap, specMap, rulesMap };
    });

    const todayIst = toIstDateString(new Date());
    const tomorrowIst = toIstDateString(addMinutes(new Date(), 24 * 60));

    // Hydrate next available slot in ONE batched DB query + apply availability/minRating filters
    const nextSlotsMap = await this.availability.getNextAvailableSlotsBatch(
      rawRows.rows.map((r) => r.doctor_clinic_id),
    );

    const enriched = rawRows.rows.map((r) => {
      const nextSlot = nextSlotsMap.get(r.doctor_clinic_id) ?? null;
        const ratingQualified = r.review_count >= MIN_RATING_REVIEW_COUNT && r.avg_rating !== null;
        const completenessScore =
          (r.bio ? 0.25 : 0) +
          (r.photo_url ? 0.25 : 0) +
          (r.qualifications?.length ? 0.25 : 0) +
          (r.languages?.length ? 0.25 : 0);

        const sponsoredPos = rawRows.featuredMap.get(r.doctor_id) ?? null;

        return {
          doctorId: r.doctor_id,
          doctorClinicId: r.doctor_clinic_id,
          name: r.doctor_name,
          slug: r.doctor_slug,
          photoUrl: r.photo_url,
          gender: r.gender,
          qualifications: r.qualifications,
          experienceYears: r.experience_years,
          languages: r.languages,
          verified: r.verification_status === 'APPROVED',
          specialties: (r.specialty_ids as string[])
            .map((id) => rawRows.specMap.get(id))
            .filter(Boolean),
          fee: r.fee,
          followupFee: r.followup_fee,
          slotMinutes: r.slot_minutes,
          autoAccept: r.auto_accept,
          clinic: {
            id: r.clinic_id,
            name: r.clinic_name,
            slug: r.clinic_slug,
            address: r.clinic_address,
            lat: r.clinic_lat,
            lng: r.clinic_lng,
            areaNameEn: r.area_name_en,
            areaNameHi: r.area_name_hi,
            areaSlug: r.area_slug,
          },
          timings: rawRows.rulesMap.get(r.doctor_clinic_id) || [],
          nextAvailableSlot: nextSlot,
          distanceKm: r.distance_km !== null ? Number(r.distance_km.toFixed(2)) : null,
          rating: ratingQualified ? Number(r.avg_rating.toFixed(1)) : null,
          rawRating: r.avg_rating !== null ? Number(r.avg_rating.toFixed(1)) : null,
          reviewCount: r.review_count,
          isSponsored: sponsoredPos !== null,
          sponsoredPosition: sponsoredPos,
          _score:
            Number(r.text_relevance || 0) * 5 +
            (nextSlot?.dateIst === todayIst ? 2.0 : nextSlot?.dateIst === tomorrowIst ? 1.0 : 0) +
            (ratingQualified ? Number(r.avg_rating) * 0.5 : 0) +
            completenessScore +
            (r.distance_km !== null ? Math.max(0, 2 - r.distance_km * 0.2) : 0),
        };
      });

    const filtered = enriched.filter((item) => {
      if (query.minRating !== undefined) {
        if ((item.rawRating ?? 0) < query.minRating) return false;
      }
      if (query.availability === 'today') {
        if (item.nextAvailableSlot?.dateIst !== todayIst) return false;
      } else if (query.availability === 'tomorrow') {
        if (
          !item.nextAvailableSlot ||
          ![todayIst, tomorrowIst].includes(item.nextAvailableSlot.dateIst)
        ) {
          return false;
        }
      }
      return true;
    });

    // Enforce Sponsored cap (max 2 at top when sort === 'relevance')
    const sponsoredItems =
      query.sort === 'relevance'
        ? filtered
            .filter((i) => i.isSponsored)
            .sort((a, b) => (a.sponsoredPosition ?? 99) - (b.sponsoredPosition ?? 99))
            .slice(0, MAX_SPONSORED_RESULTS)
        : [];
    const sponsoredSet = new Set(sponsoredItems.map((i) => i.doctorClinicId));

    const organic = filtered
      .filter((i) => !sponsoredSet.has(i.doctorClinicId))
      .map((i) => ({ ...i, isSponsored: false }));

    organic.sort((a, b) => {
      switch (query.sort) {
        case 'fee_asc':
          return a.fee - b.fee;
        case 'fee_desc':
          return b.fee - a.fee;
        case 'experience':
          return b.experienceYears - a.experienceYears;
        case 'rating':
          return (b.rating ?? 0) - (a.rating ?? 0);
        case 'distance':
          return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
        case 'availability':
          return (a.nextAvailableSlot?.startUtc ?? '9999').localeCompare(
            b.nextAvailableSlot?.startUtc ?? '9999',
          );
        default:
          return b._score - a._score;
      }
    });

    const combined = [...sponsoredItems, ...organic].map(({ _score, rawRating, sponsoredPosition, ...rest }) => rest);
    const total = combined.length;
    const start = (query.page - 1) * query.limit;
    const items = combined.slice(start, start + query.limit);

    return {
      total,
      page: query.page,
      limit: query.limit,
      sponsoredLimit: MAX_SPONSORED_RESULTS,
      items,
    };
  }
}

@ApiTags('Search')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Public()
  @Get()
  search(@Query() rawQuery: Record<string, unknown>) {
    const query = searchDoctorsQuerySchema.parse(rawQuery);
    return this.searchService.searchDoctors(query);
  }
}

@Module({
  imports: [AvailabilityModule],
  controllers: [SearchController],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
