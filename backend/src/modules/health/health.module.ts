import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { DatabaseHealthIndicator } from './indicators/database.health';
import { StorageHealthIndicator } from './indicators/storage.health';
import { SmtpHealthIndicator } from './indicators/smtp.health';
import { EmailModule } from '../email/email.module';
import { LoggerService } from '../../common/logging/logger.service';

/**
 * PrismaService (DatabaseModule) and STORAGE_PROVIDER (StorageModule) both
 * arrive through @Global modules and need no import here. EmailModule is
 * imported explicitly so SmtpHealthIndicator can borrow the transporter
 * EmailService already owns rather than building a second one per probe.
 *
 * No DiskHealthIndicator: it shells out to `df`, which does not exist in the
 * gcr.io/distroless/nodejs20 production image. See ./README.md.
 */
@Module({
  imports: [TerminusModule, EmailModule],
  controllers: [HealthController],
  providers: [DatabaseHealthIndicator, StorageHealthIndicator, SmtpHealthIndicator, LoggerService],
})
export class HealthModule {}
