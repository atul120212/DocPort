import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateReviewDto, createReviewSchema, ReplyReviewDto, replyReviewSchema } from '../../shared';
import { eq, sql } from 'drizzle-orm';
import { Request } from 'express';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { DbService } from '../../db/db.service';
import { appointments, doctorClinics, doctors, reviews } from '../../db/schema';
import { AuditService } from '../audit/audit.module';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly dbService: DbService,
    private readonly audit: AuditService,
  ) {}

  async createReview(user: AuthUser, dto: CreateReviewDto, ip?: string) {
    const created = await this.dbService.withSystemContext(async (tx) => {
      const [appt] = await tx
        .select({
          appt: appointments,
          doctorId: doctorClinics.doctorId,
        })
        .from(appointments)
        .innerJoin(doctorClinics, eq(doctorClinics.id, appointments.doctorClinicId))
        .where(eq(appointments.id, dto.appointmentId))
        .limit(1);

      if (!appt) throw new NotFoundException('APPOINTMENT_NOT_FOUND');
      if (appt.appt.createdBy !== user.userId) {
        throw new ForbiddenException('ONLY_BOOKING_PATIENT_CAN_REVIEW');
      }
      if (appt.appt.status !== 'COMPLETED') {
        throw new BadRequestException('REVIEW_ALLOWED_ONLY_AFTER_COMPLETED_VISIT');
      }

      const existing = await tx
        .select()
        .from(reviews)
        .where(eq(reviews.appointmentId, dto.appointmentId))
        .limit(1);
      if (existing.length > 0) {
        throw new ConflictException('REVIEW_ALREADY_SUBMITTED_FOR_APPOINTMENT');
      }

      const [rev] = await tx
        .insert(reviews)
        .values({
          appointmentId: dto.appointmentId,
          doctorId: appt.doctorId,
          patientUserId: user.userId,
          rating: dto.rating,
          comment: dto.comment ?? null,
          status: 'APPROVED',
        })
        .returning();
      return rev;
    });

    await this.audit.log({
      actorId: user.userId,
      action: 'REVIEW_CREATED',
      entity: 'review',
      entityId: created.id,
      ip,
    });

    return created;
  }

  async replyToReview(user: AuthUser, reviewId: string, dto: ReplyReviewDto) {
    return this.dbService.withSystemContext(async (tx) => {
      const [rev] = await tx.select().from(reviews).where(eq(reviews.id, reviewId)).limit(1);
      if (!rev) throw new NotFoundException('REVIEW_NOT_FOUND');

      const [doc] = await tx.select().from(doctors).where(eq(doctors.id, rev.doctorId)).limit(1);
      if (!doc || (doc.userId !== user.userId && user.role !== 'PLATFORM_ADMIN')) {
        throw new ForbiddenException('NOT_ALLOWED_TO_REPLY_REVIEW');
      }

      const [updated] = await tx
        .update(reviews)
        .set({ doctorReply: dto.reply, doctorRepliedAt: new Date() })
        .where(eq(reviews.id, reviewId))
        .returning();
      return updated;
    });
  }

  async reportReview(reviewId: string) {
    return this.dbService.withSystemContext(async (tx) => {
      const [updated] = await tx
        .update(reviews)
        .set({ reportedCount: sql`${reviews.reportedCount} + 1` })
        .where(eq(reviews.id, reviewId))
        .returning();
      if (!updated) throw new NotFoundException('REVIEW_NOT_FOUND');
      return { id: updated.id, reportedCount: updated.reportedCount };
    });
  }
}

@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @ApiBearerAuth()
  @Roles('PATIENT')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: CreateReviewDto, @Req() req: Request) {
    const dto = createReviewSchema.parse(body);
    return this.reviewsService.createReview(user, dto, req.ip);
  }

  @ApiBearerAuth()
  @Roles('DOCTOR', 'PLATFORM_ADMIN')
  @Post(':id/reply')
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: ReplyReviewDto,
  ) {
    const dto = replyReviewSchema.parse(body);
    return this.reviewsService.replyToReview(user, id, dto);
  }

  @ApiBearerAuth()
  @Post(':id/report')
  report(@Param('id') id: string) {
    return this.reviewsService.reportReview(id);
  }
}

@Module({
  controllers: [ReviewsController],
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
