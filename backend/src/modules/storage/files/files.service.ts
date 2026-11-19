import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { OwnershipResolverRegistry } from '../../../common/authz/ownership.registry';
import {
  BadRequestException,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '../../../common/exceptions/custom-exceptions';
import { STORAGE_PROVIDER, StorageProvider } from '../storage.types';
import { stampSoftDelete } from '../../../common/utils/actor-stamp.util';
import { sniffMime } from '../../../common/files/file-signature';

const DEFAULT_ALLOWED_MIME = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
];
const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const MAX_FILES_PER_ACCOUNT = 200;
const MAX_BYTES_PER_ACCOUNT = 200 * 1024 * 1024;

interface UploadInput {
  ownerAccountId: string;
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}

@Injectable()
export class FilesService implements OnModuleInit {
  private readonly allowedMime: string[];
  private readonly maxBytes: number;

  constructor(
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly registry: OwnershipResolverRegistry,
  ) {
    const configured = this.configService.get<string>('STORAGE_ALLOWED_MIME');
    this.allowedMime = configured
      ? configured
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : DEFAULT_ALLOWED_MIME;
    const maxConfigured = this.configService.get<number>('STORAGE_MAX_UPLOAD_BYTES');
    this.maxBytes = maxConfigured ?? DEFAULT_MAX_BYTES;
  }

  onModuleInit(): void {
    this.registry.register('file', async (id) => {
      const file = await this.prisma.file.findFirst({
        where: { id, deletedAt: null },
        select: { userId: true },
      });
      return file ? { ownerAccountId: file.userId } : null;
    });
  }

  async upload(input: UploadInput) {
    if (input.buffer.byteLength > this.maxBytes) {
      throw new PayloadTooLargeException(`File exceeds the ${this.maxBytes}-byte limit`);
    }
    if (input.buffer.byteLength === 0) {
      throw new BadRequestException('Empty file');
    }
    // The real type comes from the content, never from what the client declares:
    // a script renamed .png and sent as image/png is refused.
    const detected = sniffMime(input.buffer);
    if (!detected || !this.allowedMime.includes(detected)) {
      throw new UnsupportedMediaTypeException(
        `This file type is not allowed. Allowed: ${this.allowedMime.join(', ')}`,
      );
    }
    if (detected !== input.mimeType) {
      throw new UnsupportedMediaTypeException('The file content does not match its declared type');
    }
    // Per-account quota: uploads cannot fill the storage.
    const usage = await this.prisma.file.aggregate({
      where: { userId: input.ownerAccountId, deletedAt: null },
      _sum: { size: true },
      _count: true,
    });
    if (
      usage._count >= MAX_FILES_PER_ACCOUNT ||
      (usage._sum.size ?? 0) + input.buffer.byteLength > MAX_BYTES_PER_ACCOUNT
    ) {
      throw new PayloadTooLargeException('Storage quota reached for this account');
    }

    const key = this.buildKey(input.ownerAccountId, input.originalName);
    const result = await this.storage.put({
      key,
      body: input.buffer,
      mimeType: input.mimeType,
      metadata: { userId: input.ownerAccountId },
    });

    return this.prisma.file.create({
      data: {
        userId: input.ownerAccountId,
        storageKey: result.key,
        filename: sanitizeFilename(input.originalName),
        mimeType: input.mimeType,
        size: result.size,
      },
    });
  }

  async listOwn(userId: string) {
    return this.prisma.file.findMany({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const file = await this.prisma.file.findFirst({ where: { id, deletedAt: null } });
    if (!file) throw new NotFoundException('File not found');
    return file;
  }

  async getDownloadUrl(id: string) {
    const file = await this.findOne(id);
    const url = await this.storage.getDownloadUrl(file.storageKey, {
      expiresIn: 3600,
      filename: file.filename,
    });
    return { url, filename: file.filename, mimeType: file.mimeType, size: file.size };
  }

  async remove(id: string) {
    const file = await this.findOne(id);
    await this.prisma.file.update({ where: { id }, data: stampSoftDelete() });
    // Best-effort hard-delete in storage; failure here doesn't undo the soft delete.
    await this.storage.remove(file.storageKey).catch(() => {
      // swallowed — cron sweeps orphaned objects later if needed
    });
  }

  // ---------------------------------------------------------------------------

  private buildKey(userId: string, originalName: string): string {
    const safe = sanitizeFilename(originalName);
    const uniq = crypto.randomBytes(8).toString('hex');
    return `accounts/${userId}/${uniq}-${safe}`;
  }
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file';
}
