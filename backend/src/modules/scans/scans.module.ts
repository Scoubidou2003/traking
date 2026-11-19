import { Body, Controller, HttpCode, HttpStatus, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { ShipmentsModule } from '../shipments/shipments.module';
import { ScanDto, ScansService } from './scans.service';

@ApiTags('Scans')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('scans')
export class ScansController {
  constructor(private readonly service: ScansService) {}

  @RequirePermissions(P.SCANS_CREATE)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record a parcel scan',
    description:
      'result: ACCEPTED (event recorded), ALREADY_PROCESSED (duplicate), IDENTIFIED (lookup only), ' +
      'PROOF_REQUIRED (delivery scan — continue with the proof of delivery). Errors carry an errorCode: ' +
      'NOT_ASSIGNED, INVALID_TRANSITION, TOUR_NOT_STARTED, SCAN_CONTEXT_FORBIDDEN.',
  })
  scan(@Body() dto: ScanDto, @CurrentUser() user: RequestUser) {
    return this.service.scan(dto, user);
  }
}

@Module({
  imports: [ShipmentsModule],
  controllers: [ScansController],
  providers: [ScansService],
})
export class ScansModule {}
