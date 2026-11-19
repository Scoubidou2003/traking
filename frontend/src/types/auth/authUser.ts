import { Entity } from '@/core/types/entity';

/** The authenticated principal as returned by GET /auth/me (flattened RBAC). */
export interface AuthUser extends Entity {
  email: string;
  /** SYSTEM = platform operator (no organization), MEMBER = organization user. */
  type: 'SYSTEM' | 'MEMBER';
  firstName?: string;
  lastName?: string;
  isVerified: boolean;
  mustChangePassword: boolean;
  canPersonalizeEmail: boolean;
  roles: string[];
  permissions: string[];
  /** Kept for the template components that still read them. */
  username?: string;
  profilePictureUrl?: string;
  phone?: string;
}
