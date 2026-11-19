import './providers';
import { inject } from './core/di';
import { isSharedKv } from './core/kv';
import { SharedThrottleStore, setThrottleStore } from './http/throttle';
import { AuditService } from './modules/audit/audit.service';
import { FilesService } from './modules/storage/files/files.service';

/**
 * Services NestJS created at startup whose `onModuleInit` other code relies
 * on (e.g. FilesService registers the 'file' ownership resolver used by the
 * guards). Created once per server instance, before the first request runs.
 */
let done = false;

export function bootstrapServer(): void {
  if (done) return;
  done = true;
  // Serverless: rate-limit counters must be shared by every instance.
  if (isSharedKv()) setThrottleStore(new SharedThrottleStore());
  inject(AuditService);
  inject(FilesService);
}
