import { AuditLog } from '@prisma/client';
import { inject } from '@/server/core/di';
import { PrismaService } from '@/server/db/prisma';

/**
 * GET /admin/audit/stream — Server-Sent Events of new audit entries.
 *
 * NestJS pushed rows from an in-memory Subject of the single process. On
 * serverless the instance that writes an entry is not the one holding the
 * connection, so the stream polls the audit table for rows newer than the
 * connection (or than Last-Event-ID's row) instead. Same wire format as Nest's
 * SSE stream (`event:` / `id:` / `data:`), same 25-second heartbeat. The
 * connection is closed before the function's time limit; EventSource
 * reconnects by itself and resumes from the last row it saw.
 */
const HEARTBEAT_MS = 25_000;
const POLL_MS = 2_000;
/** Below Vercel's maxDuration for the route (300 s). */
const MAX_OPEN_MS = 280_000;

export const SSE_HEADERS: Record<string, string> = {
  'Content-Type': 'text/event-stream',
  Connection: 'keep-alive',
  'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0, no-transform',
  Pragma: 'no-cache',
  Expire: '0',
  'X-Accel-Buffering': 'no',
};

function message(type: string, id: number, data: unknown): string {
  const sanitize = (v: string) => v.replace(/[\r\n]/g, '');
  const lines = JSON.stringify(data)
    .split(/\r\n|\r|\n/)
    .map(l => `data: ${l}\n`)
    .join('');
  return `event: ${sanitize(type)}\nid: ${id}\n${lines}\n`;
}

export function auditStream(
  scopedTenantId: string | undefined,
  signal: AbortSignal
): ReadableStream<Uint8Array> {
  const prisma = inject(PrismaService);
  const encoder = new TextEncoder();
  let eventId = 0;
  let closed = false;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => {
        if (!closed) controller.enqueue(encoder.encode(chunk));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        controller.close();
      };
      signal.addEventListener('abort', close);
      // Nest commits the headers with a lone newline.
      send('\n');

      let since = new Date();
      let seenAtSince = new Set<string>();
      const opened = Date.now();
      let lastBeat = Date.now();
      while (!closed && Date.now() - opened < MAX_OPEN_MS) {
        await new Promise(resolve => setTimeout(resolve, POLL_MS));
        if (closed) break;
        const rows: AuditLog[] = await prisma.auditLog.findMany({
          where: {
            createdAt: { gte: since },
            ...(scopedTenantId && { tenantId: scopedTenantId }),
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 500,
        });
        for (const row of rows) {
          if (seenAtSince.has(row.id)) continue;
          send(message('audit', ++eventId, row));
          if (row.createdAt.getTime() > since.getTime()) {
            since = row.createdAt;
            seenAtSince = new Set();
          }
          seenAtSince.add(row.id);
        }
        if (Date.now() - lastBeat >= HEARTBEAT_MS) {
          lastBeat = Date.now();
          send(message('heartbeat', ++eventId, { at: new Date().toISOString() }));
        }
      }
      close();
    },
    cancel() {
      closed = true;
    },
  });
}
