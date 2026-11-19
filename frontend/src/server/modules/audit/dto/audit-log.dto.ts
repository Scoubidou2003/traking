import { ApiProperty } from '@/server/openapi/decorators';
import { AuditStatus } from '@prisma/client';
import { AuditAction, type AuditActionName } from '@/server/modules/audit/audit-actions';

/**
 * One audit row as returned by `GET /admin/audit`. The `*Id` fields are the
 * source of truth; the `*Name` fields are human-readable snapshots resolved at
 * write time (see AuditService).
 */
export class AuditLogDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ nullable: true, description: 'Id of the acting user (null for anonymous events)' })
  actorUserId: string | null;

  @ApiProperty({ nullable: true })
  actorEmail: string | null;

  @ApiProperty({ nullable: true, description: "Actor's display name, snapshot at write time" })
  actorName: string | null;

  @ApiProperty({
    nullable: true,
    description: 'Tenant the action belongs to (null = platform-level)',
  })
  tenantId: string | null;

  @ApiProperty({ nullable: true, description: 'Tenant name, snapshot at write time' })
  tenantName: string | null;

  @ApiProperty({
    description:
      'Action name. Derived from the route for CRUD (CREATE/READ/UPDATE/DELETE) ' +
      'or an explicit name such as LOGIN_FAILED. Not an enum — new modules add ' +
      'names without a migration.',
    example: AuditAction.DELETE,
  })
  action: AuditActionName;

  @ApiProperty({ nullable: true, description: "Resource type, e.g. 'account', 'role'" })
  resource: string | null;

  @ApiProperty({ nullable: true })
  resourceId: string | null;

  @ApiProperty({
    nullable: true,
    description: 'Resource label (user email / role name / …), snapshot',
  })
  resourceName: string | null;

  @ApiProperty({ enum: AuditStatus })
  status: AuditStatus;

  @ApiProperty({ nullable: true })
  ipAddress: string | null;

  @ApiProperty({ nullable: true })
  userAgent: string | null;

  @ApiProperty({ nullable: true, type: Object, description: 'Arbitrary action-specific detail' })
  metadata: unknown;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  archivedAt: Date | null;
}

/** Paginated envelope returned by `GET /admin/audit`. */
export class AuditLogPageDto {
  @ApiProperty({ type: [AuditLogDto] })
  data: AuditLogDto[];

  @ApiProperty({ description: 'Total rows matching the filter' })
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  limit: number;
}
