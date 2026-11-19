import 'reflect-metadata';
import { Test, TestingModule } from '@/server/core/testing';
import { ConfigService } from '@/server/config';
import * as bcrypt from 'bcryptjs';
import { PasswordService } from '@/server/modules/auth/services/password.service';
import { AuthSupportService } from '@/server/modules/auth/services/auth-support.service';
import { PrismaService } from '@/server/db/prisma';
import { EmailService } from '@/server/modules/email/email.service';
import { LoggerService } from '@/server/logging/logger';
import { EventEmitter2 } from '@/server/core/events';
import { DomainEvent } from '@/server/common/events/domain-events';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@/server/http/exceptions';

jest.mock('bcryptjs');

describe('PasswordService', () => {
  let module: TestingModule;
  let service: PasswordService;

  const mockPrisma = {
    user: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
    passwordReset: {
      updateMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    profile: { findUnique: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    $transaction: jest.fn(async (arr: Promise<unknown>[]) => Promise.all(arr)),
  };
  const mockConfig = { get: jest.fn((_k: string, def?: unknown) => def) };
  const mockLogger = { error: jest.fn() };
  const mockEmail = { sendPasswordResetEmail: jest.fn() };
  const mockEvents = { emit: jest.fn() };
  const mockSupport = {
    findActiveAccountByEmail: jest.fn(),
    bcryptRounds: jest.fn().mockReturnValue(4),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      providers: [
        PasswordService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
        { provide: LoggerService, useValue: mockLogger },
        { provide: EmailService, useValue: mockEmail },
        { provide: EventEmitter2, useValue: mockEvents },
        { provide: AuthSupportService, useValue: mockSupport },
      ],
    }).compile();
    service = module.get(PasswordService);
  });

  afterEach(async () => {
    if (module) await module.close();
    jest.clearAllMocks();
  });

  describe('requestPasswordReset', () => {
    it('is silent for an unknown or inactive account', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue(null);
      await service.requestPasswordReset('nobody@x.com');
      expect(mockPrisma.passwordReset.create).not.toHaveBeenCalled();
    });

    it('creates a reset token and emails the active account', async () => {
      mockSupport.findActiveAccountByEmail.mockResolvedValue({
        id: 'a1',
        email: 'a@b.c',
        isActive: true,
      });
      mockPrisma.profile.findUnique.mockResolvedValue({ firstName: 'Ann' });
      mockEmail.sendPasswordResetEmail.mockResolvedValue({ success: true });

      await service.requestPasswordReset('a@b.c');

      expect(mockPrisma.passwordReset.create).toHaveBeenCalled();
      expect(mockEmail.sendPasswordResetEmail).toHaveBeenCalled();
    });
  });

  describe('resetPassword', () => {
    it('throws on an invalid/expired/used token', async () => {
      mockPrisma.passwordReset.findUnique.mockResolvedValue(null);
      await expect(service.resetPassword('tok', 'NewPass1!')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rotates the password and revokes sessions on a valid token', async () => {
      mockPrisma.passwordReset.findUnique.mockResolvedValue({
        id: 'pr1',
        userId: 'a1',
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { deletedAt: null, isActive: true, email: 'a@b.c' },
      });
      (bcrypt.hash as jest.Mock).mockResolvedValue('newhash');

      await service.resetPassword('tok', 'NewPass1!');

      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockEvents.emit).toHaveBeenCalled();
    });
  });

  describe('applyPasswordChange (via changePassword / changeInitialPassword)', () => {
    it('throws NotFound when the account is missing', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      await expect(service.changePassword('a1', 'cur', 'new')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('throws when an initial change is requested but none is pending', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'a1',
        deletedAt: null,
        mustChangePassword: false,
        password: 'h',
      });
      await expect(service.changeInitialPassword('a1', 'cur', 'new')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('throws when the current password is wrong', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'a1',
        deletedAt: null,
        mustChangePassword: false,
        password: 'h',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);
      await expect(service.changePassword('a1', 'wrong', 'new')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rejects reusing the same password', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'a1',
        deletedAt: null,
        mustChangePassword: false,
        password: 'h',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      await expect(service.changePassword('a1', 'same', 'same')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rotates the password and revokes refresh tokens on success', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'a1',
        email: 'a@b.c',
        deletedAt: null,
        mustChangePassword: false,
        password: 'h',
      });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('newhash');

      await service.changePassword('a1', 'current', 'BrandNew1!');

      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockEvents.emit).toHaveBeenCalledWith(
        DomainEvent.AUDIT_RECORD,
        expect.objectContaining({ metadata: { initial: false } }),
      );
    });
  });

  describe('changeInitialPassword — email personalisation', () => {
    const baseAccount = {
      id: 'a1',
      email: 'admin.kaeyros2024@yopmail.com', // a base seed email
      deletedAt: null,
      mustChangePassword: true,
      password: 'h',
    };

    beforeEach(() => {
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('newhash');
    });

    it('changes the email when the account still carries a base seed email', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(baseAccount);
      mockPrisma.user.findFirst.mockResolvedValue(null); // not taken

      const result = await service.changeInitialPassword(
        'a1',
        'current',
        'BrandNew1!',
        'jane.doe@company.com',
      );

      expect(result).toEqual({ emailChanged: true });
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ email: 'jane.doe@company.com' }),
        }),
      );
      expect(mockEvents.emit).toHaveBeenCalledWith(
        DomainEvent.AUDIT_RECORD,
        expect.objectContaining({
          metadata: expect.objectContaining({ initialEmailChange: true }),
        }),
      );
    });

    it('rejects an email change once the account email is no longer a base email', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...baseAccount,
        email: 'already.personalised@company.com',
      });

      await expect(
        service.changeInitialPassword('a1', 'current', 'BrandNew1!', 'new@company.com'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects a new email that is already in use', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(baseAccount);
      mockPrisma.user.findFirst.mockResolvedValue({ id: 'other' });

      await expect(
        service.changeInitialPassword('a1', 'current', 'BrandNew1!', 'taken@company.com'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('treats a newEmail equal to the current email as a no-op', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(baseAccount);

      const result = await service.changeInitialPassword(
        'a1',
        'current',
        'BrandNew1!',
        'ADMIN.kaeyros2024@yopmail.com', // same, different case
      );

      expect(result).toEqual({ emailChanged: false });
      expect(mockPrisma.user.findFirst).not.toHaveBeenCalled();
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.not.objectContaining({ email: expect.anything() }),
        }),
      );
    });
  });
});
