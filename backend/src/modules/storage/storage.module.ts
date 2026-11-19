import { Module, Global } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { STORAGE_PROVIDER, StorageProvider } from './storage.types';
import { S3StorageProvider } from './providers/s3-storage.provider';
import { LocalStorageProvider } from './providers/local-storage.provider';
import { LocalFilesController } from './local-files.controller';

/**
 * Wires the active StorageProvider implementation behind the
 * STORAGE_PROVIDER token. The provider name is read from
 * STORAGE_PROVIDER env: `s3` (production) or `local` (development — files on
 * disk, served only through signed short-lived URLs). Cloudinary / azure are
 * drop-ins.
 */
@Global()
@Module({
  controllers: [LocalFilesController],
  providers: [
    S3StorageProvider,
    LocalStorageProvider,
    {
      provide: STORAGE_PROVIDER,
      useFactory: (
        configService: ConfigService,
        s3: S3StorageProvider,
        local: LocalStorageProvider,
      ): StorageProvider => {
        const name = configService.get<string>('STORAGE_PROVIDER', 's3');
        switch (name) {
          case 's3':
            return s3;
          case 'local':
            return local;
          default:
            throw new Error(`Unsupported STORAGE_PROVIDER: ${name}`);
        }
      },
      inject: [ConfigService, S3StorageProvider, LocalStorageProvider],
    },
  ],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}
