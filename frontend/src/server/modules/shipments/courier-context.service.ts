import { Injectable } from '@/server/core/nest';
import { CourierProfile } from '@prisma/client';
import { PrismaService } from '@/server/db/prisma';
import { RequestUser } from '@/server/common/authz/types';
import { requireTenantId } from '@/server/common/authz/tenant-context';
import { ForbiddenException } from '@/server/http/exceptions';
import { t } from '@/server/i18n/translate';

/**
 * Resolves "which courier is calling" for courier-app endpoints. The courier
 * identity is derived from the authenticated user — never from a parameter —
 * so a courier cannot act as a colleague.
 */
@Injectable()
export class CourierContextService {
  constructor(private readonly prisma: PrismaService) {}

  async requireCourier(user: RequestUser): Promise<CourierProfile> {
    const tenantId = requireTenantId(user);
    const courier = await this.prisma.courierProfile.findFirst({
      where: { userId: user.id, tenantId, isActive: true },
    });
    if (!courier) {
      throw new ForbiddenException(
        t(
          'logistics.couriers.profileRequired',
          'No active courier profile is linked to this account'
        ),
        'COURIER_PROFILE_REQUIRED'
      );
    }
    return courier;
  }

  /** Optional variant: staff scanning parcels have no courier profile. */
  findCourier(user: RequestUser): Promise<CourierProfile | null> {
    if (!user.tenantId) return Promise.resolve(null);
    return this.prisma.courierProfile.findFirst({
      where: { userId: user.id, tenantId: user.tenantId, isActive: true },
    });
  }
}
