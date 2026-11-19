import * as path from 'path';
import { Inject, Injectable } from '@/server/core/nest';
import {
  STORAGE_PROVIDER,
  StorageObject,
  type StorageProvider,
} from '@/server/modules/storage/storage.types';
import { BadRequestException } from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';

export type LogArchiveType = 'application' | 'audit';

/**
 * Read access to archived log bundles.
 *
 * The archives are written to the storage bucket by the log/audit archive
 * cron jobs. This service is the ONLY authenticated, permission-guarded way
 * to enumerate and download them — operators never reach into the bucket out
 * of band. Every key handed back to a download is validated against the
 * known archive prefixes so a caller cannot presign an arbitrary object.
 */
@Injectable()
export class LogsService {
  private static readonly PREFIXES: Record<LogArchiveType, string> = {
    application: 'archives/logs/',
    audit: 'archives/audit-logs/',
  };

  constructor(@Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider) {}

  async listArchives(type: LogArchiveType): Promise<StorageObject[]> {
    const objects = await this.storage.list(LogsService.PREFIXES[type]);
    return objects.sort(
      (a, b) => (b.lastModified?.getTime() ?? 0) - (a.lastModified?.getTime() ?? 0)
    );
  }

  /**
   * Presign a download for a single archive object. The key MUST live under a
   * known archive prefix — anything else is rejected so this endpoint can
   * never be turned into a generic bucket reader.
   */
  async getDownloadUrl(key: string): Promise<string> {
    // Normalise first: `archives/logs/../../tenants/…` must not pass the prefix check.
    const normalized = path.posix.normalize(key);
    const allowed =
      normalized === key &&
      !key.includes('..') &&
      !key.includes('\\') &&
      !key.startsWith('/') &&
      Object.values(LogsService.PREFIXES).some(p => normalized.startsWith(p));
    if (!allowed) {
      throw new BadRequestException(
        t('common.logs.notArchived', 'Key is not an archived log object')
      );
    }
    return this.storage.getDownloadUrl(key, { expiresIn: 300 });
  }
}
