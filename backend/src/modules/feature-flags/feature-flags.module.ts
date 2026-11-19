import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { FeatureFlagsController } from './feature-flags.controller';
import { FeatureFlagsService } from './feature-flags.service';
import { FeatureGuard } from './guards/feature.guard';
import { LoggerService } from '../../common/logging/logger.service';

/**
 * Feature/module activation.
 *
 * Registers FeatureGuard globally so `@RequireFeature(key)` works on any route
 * (no-op where the decorator is absent). Exports FeatureFlagsService so other
 * modules can resolve flags programmatically.
 */
@Module({
  controllers: [FeatureFlagsController],
  providers: [
    FeatureFlagsService,
    LoggerService,
    {
      provide: APP_GUARD,
      useClass: FeatureGuard,
    },
  ],
  exports: [FeatureFlagsService],
})
export class FeatureFlagsModule {}
