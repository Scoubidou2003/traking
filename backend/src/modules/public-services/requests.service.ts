import { Injectable } from '@nestjs/common';
import { ContactKind, RequestStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { RequestUser } from '../../common/authz/types';
import { requireTenantId } from '../../common/authz/tenant-context';
import { NotFoundException } from '../../common/exceptions/custom-exceptions';
import { t } from '../../common/i18n/translate.util';
import { BusinessRequestsService } from '../organizations/business-requests.service';

/**
 * Inbox of public-site requests. A company sees recipient requests and claims
 * about ITS parcels; the platform sees everything not tied to a company
 * (support questions, business account requests).
 */
@Injectable()
export class RequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly businessRequests: BusinessRequestsService,
  ) {}

  async organizationInbox(user: RequestUser, status: RequestStatus = RequestStatus.PENDING) {
    const tenantId = requireTenantId(user);
    const [deliveryRequests, messages, pending] = await Promise.all([
      this.prisma.deliveryRequest.findMany({
        where: { tenantId, status },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          shipment: { select: { id: true, trackingNumber: true, status: true } },
          agency: { select: { name: true, city: true } },
        },
      }),
      this.prisma.contactRequest.findMany({
        where: { tenantId, status },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.countPending(tenantId),
    ]);
    return { deliveryRequests, messages, pending };
  }

  async countPending(tenantId: string) {
    const [deliveries, messages] = await Promise.all([
      this.prisma.deliveryRequest.count({ where: { tenantId, status: RequestStatus.PENDING } }),
      this.prisma.contactRequest.count({ where: { tenantId, status: RequestStatus.PENDING } }),
    ]);
    return deliveries + messages;
  }

  async handleDelivery(id: string, status: RequestStatus, user: RequestUser) {
    const tenantId = requireTenantId(user);
    const found = await this.prisma.deliveryRequest.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!found) throw new NotFoundException(t('logistics.requests.notFound', 'Request not found'));
    return this.prisma.deliveryRequest.update({
      where: { id },
      data: { status, handledBy: user.id, handledAt: new Date() },
    });
  }

  async handleMessage(id: string, status: RequestStatus, user: RequestUser) {
    // Platform operators (no tenant) handle the platform inbox; members their company's.
    const where = user.tenantId ? { id, tenantId: user.tenantId } : { id, tenantId: null };
    const found = await this.prisma.contactRequest.findFirst({ where, select: { id: true } });
    if (!found) throw new NotFoundException(t('logistics.requests.notFound', 'Request not found'));
    return this.prisma.contactRequest.update({
      where: { id },
      data: { status, handledBy: user.id, handledAt: new Date() },
    });
  }

  /** Business requests carry the requester's existing account, if any (`account`). */
  async platformInbox(status: RequestStatus = RequestStatus.PENDING, kind?: ContactKind) {
    const rows = await this.prisma.contactRequest.findMany({
      where: { tenantId: null, status, ...(kind && { kind }) },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const accounts = await this.businessRequests.describeRequesters(
      rows.filter((r) => r.kind === ContactKind.BUSINESS),
    );
    return rows.map((r) => ({ ...r, account: accounts.get(r.id) ?? null }));
  }
}
