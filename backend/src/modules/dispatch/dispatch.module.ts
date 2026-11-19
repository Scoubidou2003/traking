import { Module } from '@nestjs/common';
import { LoggerService } from '../../common/logging/logger.service';
import { ToursModule } from '../tours/tours.module';
import { LocationsModule } from '../locations/locations.module';
import { DispatchController } from './dispatch.controller';
import { DispatchService } from './dispatch.service';
import { DemoDriveService } from './demo-drive.service';
import { GeocodingService } from './geocoding.service';
import { RecipientLocatorService } from './recipient-locator.service';

@Module({
  imports: [ToursModule, LocationsModule],
  controllers: [DispatchController],
  providers: [
    DispatchService,
    DemoDriveService,
    GeocodingService,
    RecipientLocatorService,
    LoggerService,
  ],
})
export class DispatchModule {}
