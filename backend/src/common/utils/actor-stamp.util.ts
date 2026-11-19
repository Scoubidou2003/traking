import { getActorId } from '../context/request-context.als';

/**
 * Helpers that stamp the `createdBy` / `updatedBy` / `deletedBy` columns from
 * the current request's actor.
 *
 * The actor comes from AsyncLocalStorage (set by JwtStrategy), so a service
 * never has to thread an id through its call chain. Outside a request — a cron
 * job, the seed — there is no actor and the column is left null rather than
 * being given a misleading value.
 *
 * Spread into a Prisma `data` object:
 *
 *   this.prisma.role.update({ where: { id }, data: { ...dto, ...stampUpdate() } })
 */

/** `createdBy` + `updatedBy` for a create. */
export function stampCreate(actorId = getActorId()): { createdBy?: string; updatedBy?: string } {
  return actorId ? { createdBy: actorId, updatedBy: actorId } : {};
}

/** `updatedBy` for an update. */
export function stampUpdate(actorId = getActorId()): { updatedBy?: string } {
  return actorId ? { updatedBy: actorId } : {};
}

/**
 * `deletedAt` + `deletedBy` for a soft delete. `deletedAt` is always set —
 * the delete must record its time even when no actor is attributable.
 */
export function stampSoftDelete(actorId = getActorId()): { deletedAt: Date; deletedBy?: string } {
  return { deletedAt: new Date(), ...(actorId ? { deletedBy: actorId } : {}) };
}
