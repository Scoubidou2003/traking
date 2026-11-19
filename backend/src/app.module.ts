import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_FILTER, APP_GUARD, APP_PIPE, APP_INTERCEPTOR } from '@nestjs/core';
import { WinstonModule } from 'nest-winston';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { I18nModule, AcceptLanguageResolver, QueryResolver, HeaderResolver } from 'nestjs-i18n';
import * as path from 'path';
import configuration from './config/configuration';
import { validateEnv } from './config/env.validation';
import { winstonConfig } from './common/logging/winston.config';
import { AuthzModule } from './common/authz/authz.module';
import { DatabaseModule } from './modules/database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { RolesModule } from './modules/roles/roles.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { AuditModule } from './modules/audit/audit.module';
import { SmsModule } from './modules/sms/sms.module';
import { StorageModule } from './modules/storage/storage.module';
import { FilesModule } from './modules/storage/files/files.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { LogsModule } from './modules/logs/logs.module';
import { HealthModule } from './modules/health/health.module';
import { FeatureFlagsModule } from './modules/feature-flags/feature-flags.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { SystemSettingsModule } from './modules/system-settings/system-settings.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { AgenciesModule } from './modules/agencies/agencies.module';
import { CustomersModule } from './modules/customers/customers.module';
import { ShipmentsModule } from './modules/shipments/shipments.module';
import { CouriersModule } from './modules/couriers/couriers.module';
import { ToursModule } from './modules/tours/tours.module';
import { ScansModule } from './modules/scans/scans.module';
import { LocationsModule } from './modules/locations/locations.module';
import { ProofsModule } from './modules/proofs/proofs.module';
import { TrackingModule } from './modules/tracking/tracking.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { PublicServicesModule } from './modules/public-services/public-services.module';
import { CountriesModule } from './modules/countries/countries.module';
import { DispatchModule } from './modules/dispatch/dispatch.module';
import { STORAGE_PROVIDER, StorageProvider } from './modules/storage/storage.types';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { ValidationPipe } from './common/pipes/validation.pipe';
import { LoggerService } from './common/logging/logger.service';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { PerformanceInterceptor } from './common/interceptors/performance.interceptor';
import { RequestContextMiddleware } from './common/middleware/request-context.middleware';
import { PrismaService } from './modules/database/prisma.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: ['.env.local', '.env'],
      // Fail-fast: validate the whole environment at startup. A missing or
      // malformed required variable aborts the boot with one aggregated error.
      validate: validateEnv,
    }),
    EventEmitterModule.forRoot(),
    I18nModule.forRoot({
      fallbackLanguage: 'en',
      loaderOptions: {
        path: path.join(__dirname, '/i18n/'),
        watch: true,
      },
      resolvers: [
        { use: QueryResolver, options: ['lang'] },
        AcceptLanguageResolver,
        new HeaderResolver(['x-lang']),
      ],
    }),
    WinstonModule.forRootAsync({
      imports: [ConfigModule, DatabaseModule, StorageModule],
      useFactory: (configService: ConfigService, prisma: PrismaService, storage: StorageProvider) =>
        winstonConfig(configService, prisma, storage),
      inject: [ConfigService, PrismaService, STORAGE_PROVIDER],
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => [
        {
          ttl: configService.get<number>('throttle.ttl', 60) * 1000,
          limit: configService.get<number>('throttle.limit', 100),
        },
      ],
      inject: [ConfigService],
    }),
    DatabaseModule,
    AuthModule,
    AuthzModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    AuditModule,
    SmsModule,
    StorageModule,
    FilesModule,
    JobsModule,
    LogsModule,
    HealthModule,
    FeatureFlagsModule,
    TenantsModule,
    SystemSettingsModule,
    // HexaTrace logistics domain
    OrganizationsModule,
    AgenciesModule,
    CustomersModule,
    ShipmentsModule,
    CouriersModule,
    ToursModule,
    ScansModule,
    LocationsModule,
    ProofsModule,
    TrackingModule,
    NotificationsModule,
    DashboardModule,
    PublicServicesModule,
    CountriesModule,
    DispatchModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_PIPE,
      useClass: ValidationPipe,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: PerformanceInterceptor,
    },
    LoggerService,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Express 5 (NestJS 11) routes through path-to-regexp v8, where a bare '*'
    // is no longer a valid path. '{*splat}' is the equivalent catch-all.
    consumer.apply(RequestContextMiddleware).forRoutes('{*splat}');
  }
}
