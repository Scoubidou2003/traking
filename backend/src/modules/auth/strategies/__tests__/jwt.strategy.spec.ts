import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from '../jwt.strategy';
import { AuthSessionService } from '../../services/auth-session.service';
import { JwtPayload, RequestUser } from '../../../../common/authz/types';

describe('JwtStrategy', () => {
  const mockSessionService = {
    resolveAuthenticatedUser: jest.fn(),
  } as unknown as AuthSessionService;

  const configWith = (secret?: string): ConfigService =>
    ({
      get: jest.fn().mockReturnValue(secret),
    }) as unknown as ConfigService;

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('constructs when jwt.secret is configured', () => {
    const strategy = new JwtStrategy(configWith('a-secret'), mockSessionService);
    expect(strategy).toBeDefined();
  });

  it('throws when jwt.secret is missing', () => {
    expect(() => new JwtStrategy(configWith(undefined), mockSessionService)).toThrow(
      'jwt.secret is not configured',
    );
  });

  describe('validate', () => {
    it('delegates to resolveAuthenticatedUser and returns its result', async () => {
      const payload = { sub: 'user-1' } as unknown as JwtPayload;
      const resolved = { id: 'user-1' } as unknown as RequestUser;
      (mockSessionService.resolveAuthenticatedUser as jest.Mock).mockResolvedValue(resolved);

      const strategy = new JwtStrategy(configWith('a-secret'), mockSessionService);
      const result = await strategy.validate(payload);

      expect(mockSessionService.resolveAuthenticatedUser).toHaveBeenCalledWith(payload);
      expect(result).toBe(resolved);
    });
  });
});
