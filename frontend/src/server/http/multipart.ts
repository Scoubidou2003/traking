import type { NextRequest } from 'next/server';
import { HttpException, HttpStatus } from './exceptions';

/**
 * multipart/form-data uploads with Multer's semantics, as the backend's
 * FileInterceptor / FileFieldsInterceptor (memory storage) applied them:
 * text fields become the body, files become `Express.Multer.File`s, and the
 * same limits fail with the same answers (Nest's mapping of MulterError):
 *   file over `fileSize`        → 413 "File too large"
 *   unexpected file field       → 400 "Unexpected file field - <name>"
 *   more than `files` files     → 400 "Too many files"
 *   more than `fields` fields   → 400 "Too many fields"
 * Requests that are not multipart pass through untouched (no files).
 *
 * Note: on Vercel a request body cannot exceed 4.5 MB.
 */
export interface MultipartSpec {
  /** Accepted file fields (FileFieldsInterceptor) — or a single one (FileInterceptor). */
  fields: { name: string; maxCount?: number }[];
  limits: { fileSize?: number; files?: number; fields?: number };
}

export interface MultipartResult {
  body: Record<string, string>;
  files: Record<string, Express.Multer.File[]>;
}

function nestError(message: string, status: HttpStatus, error: string): HttpException {
  const e = new HttpException({ message, error, statusCode: status }, status);
  e.name =
    status === HttpStatus.PAYLOAD_TOO_LARGE ? 'PayloadTooLargeException' : 'BadRequestException';
  return e;
}

export function isMultipart(req: NextRequest): boolean {
  return (req.headers.get('content-type') ?? '').toLowerCase().startsWith('multipart/form-data');
}

export async function parseMultipart(
  req: NextRequest,
  spec: MultipartSpec
): Promise<MultipartResult> {
  let form: FormData;
  try {
    form = await req.formData();
  } catch (err) {
    throw nestError(`Multipart: ${(err as Error).message}`, HttpStatus.BAD_REQUEST, 'Bad Request');
  }
  const allowed = new Map(spec.fields.map(f => [f.name, f.maxCount ?? Infinity]));
  const body: Record<string, string> = {};
  const files: Record<string, Express.Multer.File[]> = {};
  let fileCount = 0;
  let fieldCount = 0;
  for (const [name, value] of form.entries()) {
    if (typeof value === 'string') {
      fieldCount++;
      if (spec.limits.fields !== undefined && fieldCount > spec.limits.fields) {
        throw nestError('Too many fields', HttpStatus.BAD_REQUEST, 'Bad Request');
      }
      body[name] = value;
      continue;
    }
    fileCount++;
    if (spec.limits.files !== undefined && fileCount > spec.limits.files) {
      throw nestError('Too many files', HttpStatus.BAD_REQUEST, 'Bad Request');
    }
    const left = allowed.get(name);
    if (left === undefined || (files[name]?.length ?? 0) >= left) {
      throw nestError(`Unexpected file field - ${name}`, HttpStatus.BAD_REQUEST, 'Bad Request');
    }
    if (spec.limits.fileSize !== undefined && value.size > spec.limits.fileSize) {
      throw nestError('File too large', HttpStatus.PAYLOAD_TOO_LARGE, 'Payload Too Large');
    }
    const buffer = Buffer.from(await value.arrayBuffer());
    (files[name] ??= []).push({
      fieldname: name,
      originalname: value.name,
      encoding: '7bit',
      mimetype: value.type || 'application/octet-stream',
      size: buffer.length,
      buffer,
    });
  }
  return { body, files };
}
