import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ApiTags } from '@nestjs/swagger';
import { Public } from './common/decorators';
import { ApiExceptionFilter } from './common/filters/http-exception.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RateLimitGuard } from './common/guards/rate-limit.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { TurnstileGuard } from './common/guards/turnstile.guard';
import { IdempotencyInterceptor } from './common/interceptors/idempotency.interceptor';
import { DbService } from './db/db.service';
import { AdminModule } from './modules/admin/admin.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { AvailabilityModule } from './modules/availability/availability.module';
import { ClinicPanelModule } from './modules/clinic-panel/clinic-panel.module';
import { ConsentModule } from './modules/consent/consent.module';
import { DirectoryModule } from './modules/directory/directory.module';
import { DoctorPanelModule } from './modules/doctor-panel/doctor-panel.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { QueuesModule } from './modules/queues/queues.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { SearchModule } from './modules/search/search.module';
import { UsersModule } from './modules/users/users.module';
import { ProvidersModule } from './providers/providers.module';

@ApiTags('Root')
@Controller()
export class RootController {
  @Public()
  @Get()
  root() {
    return {
      service: 'Aligarh Doctor Finder API',
      version: 'v1',
      health: '/api/v1/health',
      docs: '/api/docs',
    };
  }
}

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly dbService: DbService) {}

  @Public()
  @Get()
  async check() {
    let dbOk = false;
    try {
      await this.dbService.pool.query('SELECT 1');
      dbOk = true;
    } catch {
      dbOk = false;
    }
    return {
      status: dbOk ? 'ok' : 'degraded',
      db: dbOk,
      timestampUtc: new Date().toISOString(),
    };
  }
}

@Module({
  imports: [
    ProvidersModule,
    AuditModule,
    QueuesModule,
    AuthModule,
    UsersModule,
    ConsentModule,
    DirectoryModule,
    SearchModule,
    AvailabilityModule,
    AppointmentsModule,
    ReviewsModule,
    MessagingModule,
    DoctorPanelModule,
    ClinicPanelModule,
    AdminModule,
  ],
  controllers: [RootController, HealthController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: TurnstileGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
