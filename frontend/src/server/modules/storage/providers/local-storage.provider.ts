import { Injectable, Logger } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import {
  StorageObject,
  StoragePresignOptions,
  StorageProvider,
  StoragePutInput,
  StoragePutResult,
} from '@/server/modules/storage/storage.types';

const DEFAULT_TTL_SECONDS = 300;

/**
 * Filesystem StorageProvider for development and single-node installs.
 *
 * Files live under LOCAL_STORAGE_DIR (default `var/storage`, git-ignored) and
 * are NEVER served statically. `getDownloadUrl` returns a URL to
 * `GET /storage/local/:token`, where the token is an HMAC-signed (key, expiry)
 * pair — the equivalent of an S3 presigned GET. Use S3 (private bucket) in
 * production: this provider has no replication or backup of its own.
 */
@Injectable()
export class LocalStorageProvider implements StorageProvider {
  private readonly logger = new Logger(LocalStorageProvider.name);
  private readonly root: string;
  private readonly secret: string;
  private readonly publicBaseUrl: string;

  constructor(config: ConfigService) {
    // Runtime path (development only): not something to bundle or trace.
    this.root = path.resolve(
      /* turbopackIgnore: true */ config.get<string>('LOCAL_STORAGE_DIR') || 'var/storage'
    );
    this.secret = `storage:${config.get<string>('jwt.secret') ?? ''}`;
    const port = config.get<number>('app.port', 3000);
    const basePath = config.get<string>('app.apiBasePath', 'api/v1');
    this.publicBaseUrl = (
      config.get<string>('PUBLIC_API_URL') || `http://localhost:${port}/${basePath}`
    ).replace(/\/$/, '');
  }

  async put(input: StoragePutInput): Promise<StoragePutResult> {
    const file = this.resolve(input.key);
    await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await fs.writeFile(file, input.body, { mode: 0o600 });
    return { key: input.key, size: input.body.length };
  }

  async remove(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }

  async getDownloadUrl(key: string, opts: StoragePresignOptions = {}): Promise<string> {
    const expires = Math.floor(Date.now() / 1000) + (opts.expiresIn ?? DEFAULT_TTL_SECONDS);
    const payload = Buffer.from(JSON.stringify({ k: key, e: expires })).toString('base64url');
    return `${this.publicBaseUrl}/storage/local/${payload}.${this.sign(payload)}`;
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }

  async list(prefix: string): Promise<StorageObject[]> {
    const dir = this.resolve(prefix.endsWith('/') ? prefix : path.dirname(prefix));
    const out: StorageObject[] = [];
    const walk = async (d: string) => {
      let entries: import('fs').Dirent[];
      try {
        entries = await fs.readdir(d, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) await walk(full);
        else {
          const key = path.relative(this.root, full).split(path.sep).join('/');
          if (!key.startsWith(prefix)) continue;
          const st = await fs.stat(full);
          out.push({ key, size: st.size, lastModified: st.mtime });
        }
      }
    };
    await walk(dir);
    return out;
  }

  async ping(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true, mode: 0o700 });
    await fs.access(this.root);
  }

  /** Returns the object key of a valid, unexpired token — or null. */
  verifyToken(token: string): string | null {
    const [payload, signature] = token.split('.');
    if (!payload || !signature) return null;
    const expected = Buffer.from(this.sign(payload));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      const { k, e } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
        k: string;
        e: number;
      };
      if (typeof k !== 'string' || typeof e !== 'number' || e < Date.now() / 1000) return null;
      return k;
    } catch {
      return null;
    }
  }

  read(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key));
  }

  /** Keys are server-generated, but never let one escape the root anyway. */
  private resolve(key: string): string {
    const full = path.resolve(this.root, key);
    if (full !== this.root && !full.startsWith(this.root + path.sep)) {
      this.logger.warn(`Rejected storage key outside root: ${key}`);
      throw new Error('Invalid storage key');
    }
    return full;
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.secret).update(payload).digest('base64url');
  }
}
