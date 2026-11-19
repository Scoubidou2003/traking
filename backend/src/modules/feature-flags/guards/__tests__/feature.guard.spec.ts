import { Reflector } from '@nestjs/core';
import { ExecutionContext } from '@nestjs/common';
import { FeatureGuard } from '../feature.guard';
import { REQUIRE_FEATURE_KEY } from '../../decorators/require-feature.decorator';
import {
  ForbiddenException,
  UnauthorizedException,
} from '../../../../common/exceptions/custom-exceptions';
import { FeatureFlagsService } from '../../feature-flags.service';

function build(meta: Record<string, unknown>, user?: { id: string }) {
  const reflector = new Reflector();
  jest
    .spyOn(reflector, 'getAllAndOverride')
    .mockImplementation((key: unknown) => meta[key as string] as never);
  const ctx = {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
  return { ctx, reflector };
}

describe('FeatureGuard', () => {
  const service = { isEnabled: jest.fn() } as unknown as jest.Mocked<
    Pick<FeatureFlagsService, 'isEnabled'>
  >;

  afterEach(() => jest.clearAllMocks());

  it('is a no-op when the route declares no @RequireFeature', async () => {
    const { ctx, reflector } = build({});
    const guard = new FeatureGuard(reflector, service as never);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(service.isEnabled).not.toHaveBeenCalled();
  });

  it('throws Unauthorized when the flag is required but no user is present', async () => {
    const { ctx, reflector } = build({ [REQUIRE_FEATURE_KEY]: 'beta' });
    const guard = new FeatureGuard(reflector, service as never);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('allows the route when the feature is enabled for the caller', async () => {
    (service.isEnabled as jest.Mock).mockResolvedValue(true);
    const { ctx, reflector } = build({ [REQUIRE_FEATURE_KEY]: 'beta' }, { id: 'acc-1' });
    const guard = new FeatureGuard(reflector, service as never);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(service.isEnabled).toHaveBeenCalledWith('acc-1', 'beta');
  });

  it('forbids the route when the feature is disabled for the caller', async () => {
    (service.isEnabled as jest.Mock).mockResolvedValue(false);
    const { ctx, reflector } = build({ [REQUIRE_FEATURE_KEY]: 'beta' }, { id: 'acc-1' });
    const guard = new FeatureGuard(reflector, service as never);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
