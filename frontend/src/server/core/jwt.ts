import jwt, { type SignOptions, type VerifyOptions } from 'jsonwebtoken';
import { Injectable } from './di';
import { config } from '../config';
import type { DurationSpec } from '../config/configuration';

/**
 * Same behaviour as @nestjs/jwt's JwtService configured like the backend's
 * AuthModule: default secret `jwt.secret`, default `expiresIn` `jwt.expiresIn`
 * (15m), per-call options merged over the defaults, `secret` per call wins.
 */
type CallOptions = (SignOptions & VerifyOptions) & { secret?: string };

@Injectable()
export class JwtService {
  private defaults() {
    return {
      secret: config.getOrThrow<string>('jwt.secret'),
      signOptions: { expiresIn: config.get<DurationSpec>('jwt.expiresIn', '15m') } as SignOptions,
    };
  }

  sign(payload: string | object | Buffer, options?: CallOptions): string {
    const { secret: callSecret, ...rest } = options ?? {};
    const d = this.defaults();
    const signOptions = { ...d.signOptions, ...rest } as SignOptions;
    return jwt.sign(payload, callSecret || d.secret, signOptions);
  }

  async signAsync(payload: string | object | Buffer, options?: CallOptions): Promise<string> {
    return this.sign(payload, options);
  }

  verify<T extends object = Record<string, unknown>>(token: string, options?: CallOptions): T {
    const { secret: callSecret, ...rest } = options ?? {};
    return jwt.verify(token, callSecret || this.defaults().secret, rest as VerifyOptions) as T;
  }

  async verifyAsync<T extends object = Record<string, unknown>>(
    token: string,
    options?: CallOptions
  ): Promise<T> {
    return this.verify<T>(token, options);
  }

  decode<T = unknown>(token: string): T {
    return jwt.decode(token) as T;
  }
}
