import { Module } from '@nestjs/common';
import { ShipmentsController } from './shipments.controller';
import { ShipmentsService } from './shipments.service';
import { ShipmentLifecycleService } from './shipment-lifecycle.service';
import { AssignmentService } from './assignment.service';
import { CourierContextService } from './courier-context.service';

@Module({
  controllers: [ShipmentsController],
  providers: [ShipmentsService, ShipmentLifecycleService, AssignmentService, CourierContextService],
  exports: [ShipmentsService, ShipmentLifecycleService, AssignmentService, CourierContextService],
})
export class ShipmentsModule {}
