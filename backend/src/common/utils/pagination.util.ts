/**
 * Normalise page/limit query params into safe bounds and a computed offset.
 *
 * Centralises the clamp that was previously repeated across the users, audit
 * and admin list endpoints (review finding F8): page is at least 1, limit is
 * bounded to [1, maxLimit], and `skip` is derived for Prisma.
 */
export interface Pagination {
  page: number;
  limit: number;
  skip: number;
}

export function clampPagination(page?: number, limit?: number, maxLimit = 100): Pagination {
  const safePage = Math.max(1, Math.trunc(page ?? 1) || 1);
  const safeLimit = Math.min(maxLimit, Math.max(1, Math.trunc(limit ?? 20) || 20));
  return { page: safePage, limit: safeLimit, skip: (safePage - 1) * safeLimit };
}
