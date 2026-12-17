import { Controller, Get, Injectable, Module, NotFoundException, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ALIGARH_HELPLINES, MEDICAL_DISCLAIMER } from '../../shared';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { Public } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import {
  areas,
  availabilityRules,
  cities,
  clinics,
  doctorClinics,
  doctors,
  reviews,
  specialties,
  symptoms,
  users,
} from '../../db/schema';
import { AvailabilityModule, AvailabilityService } from '../availability/availability.module';

@Injectable()
export class DirectoryService {
  constructor(
    private readonly dbService: DbService,
    private readonly availability: AvailabilityService,
  ) {}

  async listSpecialties() {
    return this.dbService.withSystemContext((tx) => tx.select().from(specialties));
  }

  async listAreas(citySlug = 'aligarh') {
    return this.dbService.withSystemContext(async (tx) => {
      const [city] = await tx.select().from(cities).where(eq(cities.slug, citySlug)).limit(1);
      if (!city) return [];
      return tx.select().from(areas).where(eq(areas.cityId, city.id));
    });
  }

  async listSymptoms() {
    return this.dbService.withSystemContext((tx) => tx.select().from(symptoms));
  }

  async getDoctorBySlug(slug: string) {
    const data = await this.dbService.withSystemContext(async (tx) => {
      const [doc] = await tx
        .select()
        .from(doctors)
        .where(
          and(
            eq(doctors.slug, slug),
            eq(doctors.isActive, true),
            eq(doctors.verificationStatus, 'APPROVED'),
          ),
        )
        .limit(1);
      if (!doc) throw new NotFoundException('DOCTOR_NOT_FOUND');

      const allSpecs = doc.specialtyIds.length
        ? await tx.select().from(specialties).where(inArray(specialties.id, doc.specialtyIds))
        : [];

      const dcRows = await tx
        .select({
          dc: doctorClinics,
          clinic: clinics,
          area: areas,
        })
        .from(doctorClinics)
        .innerJoin(clinics, eq(clinics.id, doctorClinics.clinicId))
        .innerJoin(areas, eq(areas.id, clinics.areaId))
        .where(and(eq(doctorClinics.doctorId, doc.id), eq(doctorClinics.isActive, true), eq(clinics.isActive, true)));

      const rulesByDc = new Map<string, Array<typeof availabilityRules.$inferSelect>>();
      for (const row of dcRows) {
        const rules = await tx
          .select()
          .from(availabilityRules)
          .where(eq(availabilityRules.doctorClinicId, row.dc.id));
        rulesByDc.set(row.dc.id, rules);
      }

      const reviewRows = await tx
        .select({
          id: reviews.id,
          rating: reviews.rating,
          comment: reviews.comment,
          doctorReply: reviews.doctorReply,
          createdAt: reviews.createdAt,
          patientName: users.name,
        })
        .from(reviews)
        .innerJoin(users, eq(users.id, reviews.patientUserId))
        .where(and(eq(reviews.doctorId, doc.id), eq(reviews.status, 'APPROVED')))
        .orderBy(desc(reviews.createdAt))
        .limit(25);

      const ratingCount = reviewRows.length;
      const avgRating =
        ratingCount > 0
          ? Number((reviewRows.reduce((s, r) => s + r.rating, 0) / ratingCount).toFixed(1))
          : null;

      return { doc, allSpecs, dcRows, rulesByDc, reviewRows, ratingCount, avgRating };
    });

    const clinicBindings = await Promise.all(
      data.dcRows.map(async (row) => {
        const nextSlot = await this.availability.getNextAvailableSlot(row.dc.id);
        return {
          doctorClinicId: row.dc.id,
          fee: row.dc.fee,
          followupFee: row.dc.followupFee,
          slotMinutes: row.dc.slotMinutes,
          autoAccept: row.dc.autoAccept,
          clinic: {
            id: row.clinic.id,
            name: row.clinic.name,
            slug: row.clinic.slug,
            address: row.clinic.address,
            area: row.area,
            lat: row.clinic.lat,
            lng: row.clinic.lng,
            phone: row.clinic.phone,
            facilities: row.clinic.facilities,
            photos: row.clinic.photos,
          },
          weeklyRules: data.rulesByDc.get(row.dc.id) || [],
          nextAvailableSlot: nextSlot,
        };
      }),
    );

    return {
      ...data.doc,
      specialties: data.allSpecs,
      clinics: clinicBindings,
      reviews: data.reviewRows,
      ratingSummary: {
        average: data.avgRating,
        count: data.ratingCount,
      },
    };
  }

  async getClinicBySlug(slug: string) {
    const data = await this.dbService.withSystemContext(async (tx) => {
      const [row] = await tx
        .select({ clinic: clinics, area: areas })
        .from(clinics)
        .innerJoin(areas, eq(areas.id, clinics.areaId))
        .where(and(eq(clinics.slug, slug), eq(clinics.isActive, true)))
        .limit(1);
      if (!row) throw new NotFoundException('CLINIC_NOT_FOUND');

      const docRows = await tx
        .select({
          dc: doctorClinics,
          doctor: doctors,
        })
        .from(doctorClinics)
        .innerJoin(doctors, eq(doctors.id, doctorClinics.doctorId))
        .where(
          and(
            eq(doctorClinics.clinicId, row.clinic.id),
            eq(doctorClinics.isActive, true),
            eq(doctors.isActive, true),
            eq(doctors.verificationStatus, 'APPROVED'),
          ),
        );

      const specs = await tx.select().from(specialties);
      const specMap = new Map(specs.map((s) => [s.id, s]));

      return { row, docRows, specMap };
    });

    const nextSlotsMap = await this.availability.getNextAvailableSlotsBatch(
      data.docRows.map((item) => item.dc.id),
    );

    const doctorsList = data.docRows.map((item) => {
      const nextAvailableSlot = nextSlotsMap.get(item.dc.id) ?? null;
      return {
        doctorClinicId: item.dc.id,
        id: item.doctor.id,
        name: item.doctor.name,
        slug: item.doctor.slug,
        photoUrl: item.doctor.photoUrl,
        qualifications: item.doctor.qualifications,
        experienceYears: item.doctor.experienceYears,
        languages: item.doctor.languages,
        verificationStatus: item.doctor.verificationStatus,
        fee: item.dc.fee,
        specialties: item.doctor.specialtyIds
          .map((id) => data.specMap.get(id))
          .filter(Boolean),
        nextAvailableSlot,
      };
    });

    return {
      ...data.row.clinic,
      area: data.row.area,
      doctors: doctorsList,
    };
  }

  async getSitemapData() {
    return this.dbService.withSystemContext(async (tx) => {
      const docSlugs = await tx
        .select({ slug: doctors.slug, updatedAt: doctors.updatedAt })
        .from(doctors)
        .where(and(eq(doctors.isActive, true), eq(doctors.verificationStatus, 'APPROVED')));
      const clinicSlugs = await tx
        .select({ slug: clinics.slug, updatedAt: clinics.updatedAt })
        .from(clinics)
        .where(eq(clinics.isActive, true));
      const specSlugs = await tx.select({ slug: specialties.slug }).from(specialties);
      const areaSlugs = await tx.select({ slug: areas.slug }).from(areas);

      return {
        doctors: docSlugs,
        clinics: clinicSlugs,
        specialties: specSlugs,
        areas: areaSlugs,
      };
    });
  }
}

@ApiTags('Public Directory')
@Controller()
export class DirectoryController {
  constructor(private readonly directoryService: DirectoryService) {}

  @Public()
  @Get('specialties')
  listSpecialties() {
    return this.directoryService.listSpecialties();
  }

  @Public()
  @Get('areas')
  listAreas() {
    return this.directoryService.listAreas();
  }

  @Public()
  @Get('symptoms')
  listSymptoms() {
    return this.directoryService.listSymptoms();
  }

  @Public()
  @Get('doctors/:slug')
  getDoctor(@Param('slug') slug: string) {
    return this.directoryService.getDoctorBySlug(slug);
  }

  @Public()
  @Get('clinics/:slug')
  getClinic(@Param('slug') slug: string) {
    return this.directoryService.getClinicBySlug(slug);
  }

  @Public()
  @Get('helplines')
  getHelplines() {
    return {
      city: 'Aligarh',
      disclaimer: MEDICAL_DISCLAIMER,
      helplines: ALIGARH_HELPLINES,
    };
  }

  @Public()
  @Get('sitemap-data')
  getSitemapData() {
    return this.directoryService.getSitemapData();
  }
}

@Module({
  imports: [AvailabilityModule],
  controllers: [DirectoryController],
  providers: [DirectoryService],
  exports: [DirectoryService],
})
export class DirectoryModule {}
