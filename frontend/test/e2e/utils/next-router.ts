import { readdirSync, statSync } from 'fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import { join, relative, sep } from 'path';
import { NextRequest } from 'next/server';

/**
 * Serves the app's API route handlers (src/app/api/**\/route.ts) from a plain
 * Node HTTP server, in process, the way Next.js routes them: static segments
 * before dynamic ones before catch-alls, `params` as a promise, 405 for a
 * known path without a handler for the method. Lets the e2e suite (supertest)
 * share fakes and the database client with the code under test.
 */
type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, unknown>> }) => Promise<Response>;

interface RouteEntry {
  file: string;
  segments: string[];
  load: () => Record<string, Handler>;
}

const API_DIR = join(__dirname, '../../../src/app');
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

function collect(dir: string, out: RouteEntry[]): void {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collect(full, out);
    else if (name === 'route.ts') {
      const segments = relative(API_DIR, dir)
        .split(sep)
        // Route groups "(name)" do not appear in the URL.
        .filter(s => s && !(s.startsWith('(') && s.endsWith(')')));
      out.push({ file: full, segments, load: () => require(full) as Record<string, Handler> });
    }
  }
}

/** Next's specificity: static (0) < dynamic (1) < catch-all (2) < optional catch-all (3). */
function rank(segment: string): number {
  if (segment.startsWith('[[...')) return 3;
  if (segment.startsWith('[...')) return 2;
  if (segment.startsWith('[')) return 1;
  return 0;
}

function compare(a: RouteEntry, b: RouteEntry): number {
  const n = Math.max(a.segments.length, b.segments.length);
  for (let i = 0; i < n; i++) {
    const ra = a.segments[i] === undefined ? -1 : rank(a.segments[i]);
    const rb = b.segments[i] === undefined ? -1 : rank(b.segments[i]);
    if (ra !== rb) return ra - rb;
  }
  return b.segments.length - a.segments.length;
}

function match(entry: RouteEntry, parts: string[]): Record<string, string | string[]> | null {
  const params: Record<string, string | string[]> = {};
  for (let i = 0; i < entry.segments.length; i++) {
    const seg = entry.segments[i];
    if (seg.startsWith('[[...') || seg.startsWith('[...')) {
      const name = seg.replace(/^\[\[?\.\.\./, '').replace(/\]\]?$/, '');
      const rest = parts.slice(i);
      if (rest.length === 0 && !seg.startsWith('[[')) return null;
      if (rest.length > 0) params[name] = rest.map(decodeURIComponent);
      return params;
    }
    const part = parts[i];
    if (part === undefined) return null;
    if (seg.startsWith('[')) params[seg.slice(1, -1)] = decodeURIComponent(part);
    else if (seg !== part) return null;
  }
  return parts.length === entry.segments.length ? params : null;
}

async function readRaw(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  const cookies = response.headers.getSetCookie();
  response.headers.forEach((value, key) => {
    if (key !== 'set-cookie') res.setHeader(key, value);
  });
  if (cookies.length) res.setHeader('set-cookie', cookies);
  res.statusCode = response.status;
  if (!response.body) return void res.end();
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}

export function createNextApiServer(): Server {
  const routes: RouteEntry[] = [];
  collect(join(API_DIR, 'api'), routes);
  routes.sort(compare);

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const parts = url.pathname.split('/').filter(Boolean);
      let found: { entry: RouteEntry; params: Record<string, string | string[]> } | null = null;
      for (const entry of routes) {
        const params = match(entry, parts);
        if (params) {
          found = { entry, params };
          break;
        }
      }
      if (!found) {
        res.statusCode = 404;
        res.setHeader('content-type', 'application/json');
        return void res.end(JSON.stringify({ statusCode: 404, message: `No route for ${url.pathname}` }));
      }
      const mod = found.entry.load();
      const method = (req.method ?? 'GET').toUpperCase();
      const handler = mod[method];
      if (!handler) {
        res.statusCode = 405;
        res.setHeader('allow', METHODS.filter(m => mod[m]).join(', '));
        return void res.end();
      }
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (Array.isArray(value)) value.forEach(v => headers.append(key, v));
        else if (value !== undefined) headers.set(key, value);
      }
      const raw = method === 'GET' || method === 'HEAD' ? undefined : await readRaw(req);
      const nextReq = new NextRequest(url, {
        method,
        headers,
        body: raw && raw.length > 0 ? new Uint8Array(raw) : undefined,
      });
      const response = await handler(nextReq, { params: Promise.resolve(found.params) });
      await send(res, response);
    } catch (err) {
      res.statusCode = 500;
      res.end(String((err as Error)?.stack ?? err));
    }
  });
}
