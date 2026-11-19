import { methodNotFound } from '@/server/http/not-found';
import { route } from '@/server/http/route';
import { inject } from '@/server/core/di';
import { parseUUID } from '@/server/http/pipes';
import { LogisticsPermission as P } from '@/server/common/authz/logistics-rbac';
import {
  CreateProofDto,
  MAX_PHOTO_BYTES,
  ProofsService,
} from '@/server/modules/proofs/proofs.service';

/** GET /api/v1/shipments/:id/proof-of-delivery — backend: ProofsController.list. */
export const GET = route({
  id: 'ProofsController.list',
  method: 'GET',
  path: '/api/v1/shipments/:id/proof-of-delivery',
  access: { permissions: [P.PROOFS_READ] },
  params: { id: parseUUID },
  doc: { tag: 'Proofs of delivery' },
  handler: ({ params, user }) => inject(ProofsService).list(params.id as string, user!),
});

/** POST /api/v1/shipments/:id/proof-of-delivery — backend: ProofsController.create. */
export const POST = route<CreateProofDto>({
  id: 'ProofsController.create',
  method: 'POST',
  path: '/api/v1/shipments/:id/proof-of-delivery',
  access: { permissions: [P.COURIER_SELF] },
  multipart: {
    fields: [
      { name: 'signature', maxCount: 1 },
      { name: 'photo', maxCount: 1 },
    ],
    limits: { fileSize: MAX_PHOTO_BYTES, files: 2, fields: 20 },
  },
  params: { id: parseUUID },
  body: CreateProofDto,
  doc: { tag: 'Proofs of delivery' },
  handler: ({ params, body, files, user }) =>
    inject(ProofsService).create(
      params.id as string,
      body,
      { signature: files.signature?.[0], photo: files.photo?.[0] },
      user!
    ),
});

// Methods this path does not serve: Nest's 404 (Next would answer 405).
export const PUT = methodNotFound;
export const PATCH = methodNotFound;
export const DELETE = methodNotFound;
