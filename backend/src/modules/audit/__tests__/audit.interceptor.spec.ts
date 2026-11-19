import 'reflect-metadata';
import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { of, throwError, lastValueFrom } from 'rxjs';
import { AuditStatus } from '@prisma/client';
import { AuditInterceptor } from '../audit.interceptor';
import { AuditService } from '../audit.service';
import { AuditMeta } from '../decorators/audit.decorator';
import { AuditAction } from '../audit-actions';

describe('AuditInterceptor', () => {
  let module: TestingModule;
  let interceptor: AuditInterceptor;
  let auditService: AuditService;

  const mockReflector = { getAllAndOverride: jest.fn() };
  const mockAuditService = { enabled: true, log: jest.fn().mockResolvedValue(undefined) };
  const actor = { id: 'acc-1', email: 'user@test.dev', tenantId: 'tenant-1' };

  /** Reflector lookups are keyed by metadata key: skip flag, then @Audit meta. */
  const withMetadata = (meta?: AuditMeta, skip = false) => {
    mockReflector.getAllAndOverride.mockImplementation((key: string) =>
      key === 'audit:skip' ? skip : meta,
    );
  };

  const buildContext = (request: Record<string, unknown> = {}): ExecutionContext =>
    ({
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => ({
          user: actor,
          method: 'DELETE',
          path: '/api/v1/users/res-42',
          route: { path: '/api/v1/users/:id' },
          params: { id: 'res-42' },
          get: () => undefined,
          ...request,
        }),
      }),
      getHandler: () => function handler() {},
      getClass: () => class Controller {},
    }) as unknown as ExecutionContext;

  const okHandler = (value: unknown = 'data'): CallHandler => ({
    handle: jest.fn().mockReturnValue(of(value)),
  });
  const errHandler = (err: Error): CallHandler => ({
    handle: jest.fn().mockReturnValue(throwError(() => err)),
  });

  beforeEach(async () => {
    mockAuditService.enabled = true;
    module = await Test.createTestingModule({
      providers: [
        AuditInterceptor,
        { provide: Reflector, useValue: mockReflector },
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();
    interceptor = module.get(AuditInterceptor);
    auditService = module.get(AuditService);
  });

  afterEach(async () => {
    await module.close();
    jest.clearAllMocks();
  });

  describe('route derivation (no decorator)', () => {
    it('derives action, resource and id from DELETE /users/:id', async () => {
      withMetadata(undefined);
      await lastValueFrom(interceptor.intercept(buildContext(), okHandler()));

      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.DELETE,
          resource: 'users',
          resourceId: 'res-42',
          status: AuditStatus.SUCCESS,
          actorUserId: 'acc-1',
        }),
        expect.anything(),
      );
    });

    it.each([
      ['POST', AuditAction.CREATE],
      ['PUT', AuditAction.UPDATE],
      ['PATCH', AuditAction.UPDATE],
      ['DELETE', AuditAction.DELETE],
    ])('maps %s to %s', async (method, expected) => {
      withMetadata(undefined);
      await lastValueFrom(interceptor.intercept(buildContext({ method }), okHandler()));
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: expected }),
        expect.anything(),
      );
    });

    it('strips the api prefix and version segment from the resource', async () => {
      withMetadata(undefined);
      await lastValueFrom(
        interceptor.intercept(
          buildContext({ route: { path: '/api/v2/tenants/:id' }, method: 'PATCH' }),
          okHandler(),
        ),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ resource: 'tenants' }),
        expect.anything(),
      );
    });

    it('reports the owning resource for a nested route', async () => {
      withMetadata(undefined);
      await lastValueFrom(
        interceptor.intercept(
          buildContext({
            route: { path: '/api/v1/features/definitions/:key/overrides' },
            method: 'PUT',
            params: { key: 'beta' },
          }),
          okHandler(),
        ),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ resource: 'features', resourceId: 'beta' }),
        expect.anything(),
      );
    });

    it('recovers the id from the response on a create', async () => {
      withMetadata(undefined);
      await lastValueFrom(
        interceptor.intercept(
          buildContext({ method: 'POST', route: { path: '/api/v1/tenants' }, params: {} }),
          okHandler({ id: 'new-1', name: 'Acme' }),
        ),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: AuditAction.CREATE, resourceId: 'new-1' }),
        expect.anything(),
      );
    });

    it('falls back to a key for key-addressed resources', async () => {
      withMetadata(undefined);
      await lastValueFrom(
        interceptor.intercept(
          buildContext({ method: 'PUT', route: { path: '/api/v1/system-settings' }, params: {} }),
          okHandler({ key: 'platform.name', value: 'Acme' }),
        ),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ resourceId: 'platform.name' }),
        expect.anything(),
      );
    });

    it('does not invent an id from a list response', async () => {
      withMetadata(undefined);
      await lastValueFrom(
        interceptor.intercept(
          buildContext({ method: 'POST', route: { path: '/api/v1/tenants' }, params: {} }),
          okHandler([{ id: 'a' }, { id: 'b' }]),
        ),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ resourceId: undefined }),
        expect.anything(),
      );
    });

    it('prefers the route param over the response id', async () => {
      withMetadata(undefined);
      await lastValueFrom(
        interceptor.intercept(buildContext({ method: 'PATCH' }), okHandler({ id: 'other' })),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ resourceId: 'res-42' }),
        expect.anything(),
      );
    });

    it('does NOT audit an undecorated read', async () => {
      withMetadata(undefined);
      await lastValueFrom(
        interceptor.intercept(
          buildContext({ method: 'GET', route: { path: '/api/v1/users' } }),
          okHandler(),
        ),
      );
      expect(auditService.log).not.toHaveBeenCalled();
    });
  });

  describe('decorator overrides', () => {
    it('prefers an explicit action and resource over the derived ones', async () => {
      withMetadata({ action: AuditAction.ACCOUNT_DISABLED, resource: 'account' });
      await lastValueFrom(interceptor.intercept(buildContext({ method: 'POST' }), okHandler()));

      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: AuditAction.ACCOUNT_DISABLED, resource: 'account' }),
        expect.anything(),
      );
    });

    it('audits a read when the route is explicitly decorated', async () => {
      withMetadata({ action: AuditAction.RESOURCE_ACCESSED });
      await lastValueFrom(
        interceptor.intercept(
          buildContext({ method: 'GET', route: { path: '/api/v1/logs/archives' } }),
          okHandler(),
        ),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: AuditAction.RESOURCE_ACCESSED }),
        expect.anything(),
      );
    });

    it('honours a custom resourceIdParam', async () => {
      withMetadata({ resourceIdParam: 'userId' });
      await lastValueFrom(
        interceptor.intercept(
          buildContext({ params: { key: 'beta', userId: 'u-7' } }),
          okHandler(),
        ),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ resourceId: 'u-7' }),
        expect.anything(),
      );
    });

    it('skips the route entirely when @NoAudit is present', async () => {
      withMetadata(undefined, true);
      await lastValueFrom(interceptor.intercept(buildContext(), okHandler()));
      expect(auditService.log).not.toHaveBeenCalled();
    });
  });

  describe('outcomes', () => {
    it('records FAILURE and rethrows when the handler errors', async () => {
      withMetadata(undefined);
      const boom = new Error('boom');
      await expect(
        lastValueFrom(interceptor.intercept(buildContext(), errHandler(boom))),
      ).rejects.toThrow('boom');

      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          status: AuditStatus.FAILURE,
          metadata: { error: 'boom' },
        }),
        expect.anything(),
      );
    });

    it('tolerates an unauthenticated request', async () => {
      withMetadata(undefined);
      await lastValueFrom(interceptor.intercept(buildContext({ user: undefined }), okHandler()));

      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ actorUserId: undefined, actorEmail: undefined }),
        expect.anything(),
      );
    });

    it('does nothing at all while the trail is disabled', async () => {
      mockAuditService.enabled = false;
      withMetadata(undefined);
      await lastValueFrom(interceptor.intercept(buildContext(), okHandler()));
      expect(auditService.log).not.toHaveBeenCalled();
    });
  });
});
