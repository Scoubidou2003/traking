import type { AuthUser } from '@/types/auth/authUser';

type UserApiResponse = Record<string, unknown>;

export class AuthMapper {
  static fromRaw(raw: UserApiResponse): AuthUser {
    return {
      id: raw.id as string,
      email: raw.email as string,
      type: raw.type === 'SYSTEM' ? 'SYSTEM' : 'MEMBER',
      firstName: (raw.firstName as string | undefined) ?? undefined,
      lastName: (raw.lastName as string | undefined) ?? undefined,
      isVerified: Boolean(raw.isEmailVerified ?? raw.isVerified),
      mustChangePassword: Boolean(raw.mustChangePassword),
      canPersonalizeEmail: Boolean(raw.canPersonalizeEmail),
      roles: (raw.roles as string[]) ?? [],
      permissions: (raw.permissions as string[]) ?? [],
    };
  }
}
