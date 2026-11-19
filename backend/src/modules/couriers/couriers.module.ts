import { Module } from '@nestjs/common';
import { CouriersController } from './couriers.controller';
import { CouriersService } from './couriers.service';
import { OrganizationsModule } from '../organizations/organizations.module';
import { ShipmentsModule } from '../shipments/shipments.module';

@Module({
  imports: [OrganizationsModule, ShipmentsModule],
  controllers: [CouriersController],
  providers: [CouriersService],
})
export class CouriersModule {}
