import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { FilesService } from './files.service';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CheckOwnership } from '../../../common/decorators/check-ownership.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { BadRequestException } from '../../../common/exceptions/custom-exceptions';
import { FileDownloadDto, FileDto } from './dto/files.dto';
import { ErrorResponseDto } from '../../../common/dto/api-error.dto';
import { ApiAuthErrors, ApiNotFound } from '../../../common/decorators/api-responses.decorator';

@ApiTags('Files')
@ApiAuthErrors()
@ApiBearerAuth('JWT')
@Controller('files')
export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  @RequirePermissions('files:upload')
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  @ApiOperation({ summary: 'Upload a file owned by the current account' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @ApiCreatedResponse({ description: 'The stored file record.', type: FileDto })
  @ApiBadRequestResponse({
    description: 'The `file` field is missing, or the upload exceeds 10 MB.',
    type: ErrorResponseDto,
  })
  async upload(
    @CurrentUser('id') userId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('file field is required');
    return this.filesService.upload({
      ownerAccountId: userId,
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: file.mimetype,
    });
  }

  @RequirePermissions('files:read:own')
  @Get('me')
  @ApiOperation({ summary: 'List the current account files' })
  @ApiOkResponse({
    description: 'Files owned by the calling account.',
    type: [FileDto],
  })
  listOwn(@CurrentUser('id') userId: string) {
    return this.filesService.listOwn(userId);
  }

  @RequirePermissions('files:read:own')
  @CheckOwnership({ resource: 'file', param: 'id' })
  @Get(':id/download')
  @ApiOperation({ summary: 'Presigned GET URL for downloading the file (own only)' })
  @ApiOkResponse({
    description: 'A short-lived presigned download URL plus the file metadata.',
    type: FileDownloadDto,
  })
  @ApiNotFound('file')
  download(@Param('id', ParseUUIDPipe) id: string) {
    return this.filesService.getDownloadUrl(id);
  }

  @RequirePermissions('files:delete:own')
  @CheckOwnership({ resource: 'file', param: 'id' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a file (own only)' })
  @ApiNoContentResponse({ description: 'File soft-deleted. No body is returned.' })
  @ApiNotFound('file')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.filesService.remove(id);
  }
}
