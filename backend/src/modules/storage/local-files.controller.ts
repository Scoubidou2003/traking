import { Controller, Get, Inject, Param, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { NotFoundException } from '../../common/exceptions/custom-exceptions';
import { STORAGE_PROVIDER, StorageProvider } from './storage.types';
import { LocalStorageProvider } from './providers/local-storage.provider';

const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

/**
 * Serves a file of the local storage provider for a signed, short-lived token
 * (see LocalStorageProvider.getDownloadUrl). Public on purpose — the token IS
 * the authorization, exactly like an S3 presigned URL — and answers 404 for
 * anything invalid so tokens cannot be probed.
 */
@ApiExcludeController()
@Controller('storage/local')
export class LocalFilesController {
  constructor(@Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider) {}

  @Public()
  @Get(':token')
  async download(@Param('token') token: string, @Res() res: Response): Promise<void> {
    if (!(this.storage instanceof LocalStorageProvider)) throw new NotFoundException();
    const key = this.storage.verifyToken(token);
    if (!key) throw new NotFoundException();
    let body: Buffer;
    try {
      body = await this.storage.read(key);
    } catch {
      throw new NotFoundException();
    }
    const ext = key.split('.').pop()?.toLowerCase() ?? '';
    res.setHeader('Content-Type', CONTENT_TYPES[ext] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    // Proof images are displayed by the web app, which runs on another origin.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(body);
  }
}
