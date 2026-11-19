import { Module } from '@nestjs/common';
import { LogsController } from './logs.controller';
import { LogsService } from './logs.service';

/**
 * Read-only retrieval surface for archived log bundles. StorageModule is
 * @Global, so STORAGE_PROVIDER is available without an explicit import.
 */
@Module({
  controllers: [LogsController],
  providers: [LogsService],
  exports: [LogsService],
})
export class LogsModule {}
