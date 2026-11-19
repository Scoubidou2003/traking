import { Inject, Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { Cron } from '@/server/core/cron';
import { LoggerService } from '@/server/logging/logger';
import { STORAGE_PROVIDER, type StorageProvider } from '@/server/modules/storage/storage.types';

const ARCHIVE_PREFIXES = ['archives/logs/', 'archives/audit-logs/'];

/**
 * Bucket-side retention for archived logs.
 *
 * `LogArchiveJob` / `AuditArchiveJob` ship `.jsonl.gz` bundles to the storage
 * bucket and delete the live DB rows, but nothing ever expires the bucket
 * objects — they would accumulate forever (review finding F5). This cron
 * deletes archive objects older than the configured retention window.
 *
 * On S3 the equivalent can also be expressed as a bucket lifecycle
 * (expiration) rule on the `archives/` prefixes; this cron keeps the policy
 * in the app so it works across every StorageProvider.
 */
@Injectable()
export class LogBucketPurgeJob {
  constructor(
    private readonly configService: ConfigService,
    private readonly logger: LoggerService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider
  ) {}

  // Daily at 03:30, after the archive jobs (02:00 / 02:30) have run.
  @Cron('30 3 * * *', { name: 'log-bucket-purge' })
  async run(): Promise<void> {
    const days = this.configService.get<number>('LOG_ARCHIVE_BUCKET_RETENTION_DAYS', 365);
    const cutoff = Date.now() - days * 86400_000;
    let deleted = 0;

    for (const prefix of ARCHIVE_PREFIXES) {
      const objects = await this.storage.list(prefix);
      for (const obj of objects) {
        const age = obj.lastModified?.getTime();
        if (age !== undefined && age < cutoff) {
          await this.storage.remove(obj.key);
          deleted += 1;
        }
      }
    }

    this.logger.log(
      `Bucket purge complete: removed ${deleted} archive object(s) older than ${days}d`,
      'LogBucketPurgeJob'
    );
  }
}
