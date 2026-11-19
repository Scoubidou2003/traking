import { Controller, DefaultValuePipe, Get, ParseEnumPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import { LogsService, LogArchiveType } from './logs.service';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { Audit } from '../audit/decorators/audit.decorator';
import { AuditAction } from '../audit/audit-actions';
import { LogArchiveDownloadDto, LogArchiveDto } from './dto/logs.dto';
import { ErrorResponseDto } from '../../common/dto/api-error.dto';
import { ApiAuthErrors } from '../../common/decorators/api-responses.decorator';

enum LogArchiveTypeParam {
  application = 'application',
  audit = 'audit',
}

@ApiTags('Logs')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('logs')
export class LogsController {
  constructor(private readonly service: LogsService) {}

  @RequirePermissions('logs:read')
  @Get('archives')
  @ApiOperation({ summary: 'List archived log bundles (application or audit)' })
  @ApiQuery({ name: 'type', required: false, enum: LogArchiveTypeParam })
  @ApiOkResponse({ description: 'Archive objects, newest first.', type: [LogArchiveDto] })
  listArchives(
    @Query(
      'type',
      new DefaultValuePipe(LogArchiveTypeParam.application),
      new ParseEnumPipe(LogArchiveTypeParam),
    )
    type: LogArchiveType,
  ) {
    return this.service.listArchives(type);
  }

  @RequirePermissions('logs:read')
  @Audit({ action: AuditAction.RESOURCE_ACCESSED, resource: 'log-archive' })
  @Get('archives/download')
  @ApiOperation({ summary: 'Get a short-lived presigned download URL for one archive object' })
  @ApiQuery({ name: 'key', required: true, type: String })
  @ApiOkResponse({ description: 'A short-lived presigned URL.', type: LogArchiveDownloadDto })
  @ApiBadRequestResponse({
    description: 'The key does not live under a known archive prefix.',
    type: ErrorResponseDto,
  })
  async download(@Query('key') key: string) {
    const url = await this.service.getDownloadUrl(key);
    return { url };
  }
}
