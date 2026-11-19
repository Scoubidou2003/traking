import { Module } from '@nestjs/common';
import { ShipmentsModule } from '../shipments/shipments.module';
import { OrganizationsModule } from '../organizations/organizations.module';
import { LocationsModule } from '../locations/locations.module';
import { EmailModule } from '../email/email.module';
import { LoggerService } from '../../common/logging/logger.service';
import {
  CustomerSpaceController,
  PublicServicesController,
  RecipientSpaceController,
  RequestsController,
} from './public-services.controller';
import { PublicServicesService } from './public-services.service';
import { CustomerSpaceService } from './customer-space.service';
import { RequestsService } from './requests.service';

@Module({
  imports: [ShipmentsModule, OrganizationsModule, LocationsModule, EmailModule],
  controllers: [
    PublicServicesController,
    RecipientSpaceController,
    CustomerSpaceController,
    RequestsController,
  ],
  providers: [PublicServicesService, CustomerSpaceService, RequestsService, LoggerService],
})
export class PublicServicesModule {}
