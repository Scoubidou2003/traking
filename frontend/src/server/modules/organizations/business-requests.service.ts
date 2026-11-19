import { Injectable } from '@/server/core/nest';
import { ConfigService } from '@/server/config';
import { ContactKind, Prisma, RequestStatus, UserType } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import { maskEmail } from '@/server/logging/redact';
import { RequestUser } from '@/server/common/authz/types';
import { LogisticsRole } from '@/server/common/authz/logistics-rbac';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';
import { stampUpdate } from '@/server/common/utils/actor-stamp.util';
import { OrganizationsService } from '@/server/modules/organizations/organizations.service';
import { MembersService } from '@/server/modules/organizations/members.service';
import { businessAccountCopy } from '@/server/modules/organizations/business-account-messages';
import { ApproveBusinessRequestDto } from '@/server/modules/organizations/dto/organizations.dto';

/** Roles of a self-registered individual (online booking) account. */
const INDIVIDUAL_ROLES = new Set(['CUSTOMER', 'USER']);
/** Phones are compared on their last digits: "+33 6 12…" and "0612…" are the same line. */
const PHONE_TAIL = 9;

export type AccountKind = 'INDIVIDUAL' | 'ORGANIZATION_MEMBER' | 'PLATFORM';

/** What the platform team needs to judge a business request (no secrets). */
export interface RequesterAccount {
  userId: string;
  matchedBy: 'EMAIL' | 'PHONE';
  kind: AccountKind;
  email: string;
  name: string | null;
  phone: string | null;
  roles: string[];
  organizationName: string | null;
  isEmailVerified: boolean;
  createdAt: Date;
  lastLoginAt: Date | null;
  /** Parcels this account booked online as an individual. */
  shipmentsCount: number;
}

const ACCOUNT_SELECT = {
  id: true,
  email: true,
  type: true,
  tenantId: true,
  isEmailVerified: true,
  createdAt: true,
  lastLoginAt: true,
  profile: { select: { firstName: true, lastName: true, phone: true } },
  userRoles: { select: { role: { select: { name: true } } } },
  tenant: { select: { name: true } },
} satisfies Prisma.UserSelect;

type AccountRow = Prisma.UserGetPayload<{ select: typeof ACCOUNT_SELECT }>;

function phoneTail(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= PHONE_TAIL ? digits.slice(-PHONE_TAIL) : null;
}

function accountKind(a: Pick<AccountRow, 'type' | 'tenantId'>): AccountKind {
  if (a.type === UserType.SYSTEM) return 'PLATFORM';
  return a.tenantId ? 'ORGANIZATION_MEMBER' : 'INDIVIDUAL';
}

/**
 * Business account requests sent from the public "Professionals" page.
 *
 * The platform team sees, for each request, whether the requester already has
 * an account (same email, or else same phone number) and what kind. Approving
 * a request opens the organization and makes the requester its owner: an
 * individual account is converted in place (same login, same password), a
 * requester without an account gets a new owner account with a temporary
 * password. Both are told by email.
 */
@Injectable()
export class BusinessRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organizations: OrganizationsService,
    private readonly members: MembersService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
    private readonly logger: LoggerService
  ) {}

  /** Existing account of each requester, keyed by request id (one query per kind of match). */
  async describeRequesters(
    requests: { id: string; email: string; phone: string | null }[]
  ): Promise<Map<string, RequesterAccount>> {
    const out = new Map<string, RequesterAccount>();
    if (requests.length === 0) return out;

    const emails = [...new Set(requests.map(r => r.email.trim().toLowerCase()))];
    const byEmail = new Map(
      (
        await this.prisma.user.findMany({
          where: { email: { in: emails }, deletedAt: null },
          select: ACCOUNT_SELECT,
        })
      ).map(u => [u.email, u])
    );

    // Phone match only for requesters whose email is unknown.
    const tails = [
      ...new Set(
        requests
          .filter(r => !byEmail.has(r.email.trim().toLowerCase()))
          .map(r => phoneTail(r.phone))
          .filter((x): x is string => !!x)
      ),
    ];
    const byPhone = new Map<string, AccountRow>();
    if (tails.length > 0) {
      const hits = await this.prisma.$queryRaw<{ userId: string; tail: string }[]>`
        SELECT p."userId" AS "userId",
               right(regexp_replace(p.phone, '\\D', '', 'g'), ${PHONE_TAIL}) AS tail
        FROM user_profiles p
        JOIN users u ON u.id = p."userId" AND u."deletedAt" IS NULL
        WHERE p.phone IS NOT NULL
          AND right(regexp_replace(p.phone, '\\D', '', 'g'), ${PHONE_TAIL}) = ANY(${tails})`;
      const users = await this.prisma.user.findMany({
        where: { id: { in: [...new Set(hits.map(h => h.userId))] } },
        select: ACCOUNT_SELECT,
      });
      const byId = new Map(users.map(u => [u.id, u]));
      for (const h of hits) {
        const u = byId.get(h.userId);
        if (u && !byPhone.has(h.tail)) byPhone.set(h.tail, u);
      }
    }

    const matched = new Map<string, { row: AccountRow; matchedBy: 'EMAIL' | 'PHONE' }>();
    for (const r of requests) {
      const e = byEmail.get(r.email.trim().toLowerCase());
      const tail = phoneTail(r.phone);
      const p = !e && tail ? byPhone.get(tail) : undefined;
      if (e) matched.set(r.id, { row: e, matchedBy: 'EMAIL' });
      else if (p) matched.set(r.id, { row: p, matchedBy: 'PHONE' });
    }

    const counts = await this.individualShipmentCounts([
      ...new Set([...matched.values()].map(m => m.row.id)),
    ]);
    for (const [requestId, { row, matchedBy }] of matched) {
      const name = [row.profile?.firstName, row.profile?.lastName].filter(Boolean).join(' ');
      out.set(requestId, {
        userId: row.id,
        matchedBy,
        kind: accountKind(row),
        email: row.email,
        name: name || null,
        phone: row.profile?.phone ?? null,
        roles: row.userRoles.map(ur => ur.role.name),
        organizationName: row.tenant?.name ?? null,
        isEmailVerified: row.isEmailVerified,
        createdAt: row.createdAt,
        lastLoginAt: row.lastLoginAt,
        shipmentsCount: counts.get(row.id) ?? 0,
      });
    }
    return out;
  }

  private async individualShipmentCounts(userIds: string[]): Promise<Map<string, number>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.prisma.customer.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, _count: { select: { shipments: true } } },
    });
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (r.userId) counts.set(r.userId, (counts.get(r.userId) ?? 0) + r._count.shipments);
    }
    return counts;
  }

  /**
   * Open the organization asked for and make the requester its owner.
   * Only the EMAIL of the request decides which account is converted: a phone
   * match is shown to the team as a hint, never acted upon.
   */
  async approve(requestId: string, dto: ApproveBusinessRequestDto, actor: RequestUser) {
    const request = await this.prisma.contactRequest.findFirst({
      where: { id: requestId, tenantId: null },
    });
    if (!request)
      throw new NotFoundException(t('logistics.requests.notFound', 'Request not found'));
    if (request.kind !== ContactKind.BUSINESS) {
      throw new BadRequestException(
        t('logistics.requests.notBusiness', 'Only a business account request can be approved')
      );
    }
    if (request.status === RequestStatus.REJECTED) {
      throw new BadRequestException(
        t('logistics.requests.rejected', 'This request was rejected: it cannot be approved')
      );
    }

    const email = request.email.trim().toLowerCase();
    const existing = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
      select: ACCOUNT_SELECT,
    });
    if (existing) this.assertConvertible(existing);
    await this.organizations.assertSlugFree(dto.slug);

    const ownerRole = await this.prisma.role.findUnique({
      where: { name: LogisticsRole.ORGANIZATION_OWNER },
      select: { id: true, name: true },
    });
    if (!ownerRole) {
      throw new BadRequestException(
        t('common.users.rolesDoNotExist', 'One or more roles do not exist')
      );
    }

    const result = await this.prisma.$transaction(async tx => {
      const organization = await this.organizations.createTenant(dto, actor.id, tx);
      let owner: { userId: string; email: string; role: string; temporaryPassword: string | null };
      if (existing) {
        // Same login, same password: the individual account now runs the company.
        await tx.user.update({
          where: { id: existing.id },
          data: { tenantId: organization.id, ...stampUpdate(actor.id) },
        });
        await tx.userRole.deleteMany({ where: { userId: existing.id } });
        await tx.userRole.create({
          data: { userId: existing.id, roleId: ownerRole.id, createdBy: actor.id },
        });
        if (request.phone && !existing.profile?.phone) {
          await tx.profile.upsert({
            where: { userId: existing.id },
            create: { userId: existing.id, phone: request.phone },
            update: { phone: request.phone },
          });
        }
        // Open sessions were issued for the individual space: sign in again.
        await tx.refreshToken.updateMany({
          where: { userId: existing.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        owner = { userId: existing.id, email, role: ownerRole.name, temporaryPassword: null };
      } else {
        const [first, ...rest] = request.name.trim().split(/\s+/);
        owner = await this.members.createMember(
          {
            tenantId: organization.id,
            email,
            firstName: dto.owner?.firstName?.trim() || first,
            lastName: dto.owner?.lastName?.trim() || rest.join(' ') || first,
            phone: request.phone ?? undefined,
            role: LogisticsRole.ORGANIZATION_OWNER,
            actorRank: actor.rank,
            actorId: actor.id,
          },
          tx
        );
      }
      await tx.contactRequest.update({
        where: { id: request.id },
        data: { status: RequestStatus.HANDLED, handledBy: actor.id, handledAt: new Date() },
      });
      return { organization, owner };
    });

    const emailSent = await this.notifyOwner({
      to: email,
      organization: result.organization.name,
      locale: dto.defaultLocale,
      temporaryPassword: result.owner.temporaryPassword,
    });
    return {
      ...result,
      owner: { ...result.owner, converted: !!existing },
      emailSent,
    };
  }

  private assertConvertible(account: AccountRow): void {
    const kind = accountKind(account);
    if (kind === 'PLATFORM') {
      throw new ConflictException(
        t(
          'logistics.requests.platformAccount',
          'This email belongs to a platform account: it cannot own a company'
        )
      );
    }
    if (kind === 'ORGANIZATION_MEMBER') {
      throw new ConflictException(
        t(
          'logistics.requests.alreadyMember',
          'This email already belongs to a member of the company {organization}',
          { organization: account.tenant?.name ?? '' }
        )
      );
    }
    if (account.userRoles.some(ur => !INDIVIDUAL_ROLES.has(ur.role.name))) {
      throw new ConflictException(
        t(
          'logistics.requests.notIndividual',
          'This account has staff roles: change it from the users page instead'
        )
      );
    }
  }

  /** Never fails the approval: the team still sees the result and can pass it on. */
  private async notifyOwner(input: {
    to: string;
    organization: string;
    locale: string;
    temporaryPassword: string | null;
  }): Promise<boolean> {
    const copy = businessAccountCopy(
      input.locale,
      input.temporaryPassword ? 'created' : 'converted',
      input.organization
    );
    const base = this.config
      .get<string>('app.frontendUrl', 'http://localhost:3010')
      .replace(/\/$/, '');
    const res = await this.email.sendEmail({
      to: input.to,
      subject: copy.subject,
      template: 'business-account-ready',
      context: {
        ...copy,
        lang: input.locale,
        brand: this.config.get<string>('BRAND_NAME', 'HexaTrace'),
        organization: input.organization,
        email: input.to,
        temporaryPassword: input.temporaryPassword,
        loginUrl: `${base}/login`,
      },
    });
    if (!res.success) {
      this.logger.warn(
        `Business account email to ${maskEmail(input.to)} not sent: ${res.error ?? 'unknown error'}`,
        'BusinessRequestsService'
      );
    }
    return res.success;
  }
}
