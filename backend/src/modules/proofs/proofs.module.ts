import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';
import { RequestUser } from '../../common/authz/types';
import { LogisticsPermission as P } from '../../common/authz/logistics-rbac';
import { LoggerService } from '../../common/logging/logger.service';
import { ShipmentsModule } from '../shipments/shipments.module';
import { CreateProofDto, MAX_PHOTO_BYTES, ProofsService } from './proofs.service';

@ApiTags('Proofs of delivery')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('shipments/:id/proof-of-delivery')
export class ProofsController {
  constructor(private readonly service: ProofsService) {}

  @RequirePermissions(P.COURIER_SELF)
  @Post()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'signature', maxCount: 1 },
        { name: 'photo', maxCount: 1 },
      ],
      // Hard cap at the parser; precise per-file limits are checked in the service.
      { storage: memoryStorage(), limits: { fileSize: MAX_PHOTO_BYTES, files: 2, fields: 20 } },
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Courier: record the delivery outcome with its proofs',
    description:
      'multipart/form-data — fields of CreateProofDto plus optional files `signature` (PNG) and ' +
      '`photo` (JPEG/PNG/WebP). The organization proof policy decides which are mandatory.',
  })
  create(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProofDto,
    @UploadedFiles()
    files: { signature?: Express.Multer.File[]; photo?: Express.Multer.File[] } | undefined,
    @CurrentUser() user: RequestUser,
  ) {
    return this.service.create(
      id,
      dto,
      { signature: files?.signature?.[0], photo: files?.photo?.[0] },
      user,
    );
  }

  @RequirePermissions(P.PROOFS_READ)
  @Get()
  @ApiOperation({ summary: 'Proofs of a shipment with short-lived download URLs (audited)' })
  list(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.list(id, user);
  }
}

@Module({
  imports: [ShipmentsModule],
  controllers: [ProofsController],
  providers: [ProofsService, LoggerService],
})
export class ProofsModule {}
