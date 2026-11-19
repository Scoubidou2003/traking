import { Module } from '@nestjs/common';
import { SystemSettingsService } from './system-settings.service';
import { SystemSettingsController } from './system-settings.controller';

/**
 * Platform-wide runtime configuration, managed by SYSTEM_ADMIN.
 * Exported so other modules can read settings without going through HTTP.
 */
@Module({
  controllers: [SystemSettingsController],
  providers: [SystemSettingsService],
  exports: [SystemSettingsService],
})
export class SystemSettingsModule {}
