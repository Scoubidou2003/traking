import 'reflect-metadata';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Prisma } from '@prisma/client';
import { requestContextStorage } from '../context';
import { resolveRequestLanguage, t } from '../../i18n/translate';
import { MemoryThrottleStore } from '../throttle';
import { normalizeIp } from '../client-ip';
import { validateDto } from '../validation';
import { toErrorResult } from '../errors';
import { AccountLockedException, BadRequestException, NotFoundException } from '../exceptions';

/**
 * The HTTP foundation must behave like the NestJS backend. Where the backend
 * relied on a library (nestjs-i18n, @nestjs/throttler), the original
 * implementation is loaded from backend/node_modules and compared directly,
 * for as long as backend/ exists.
 */
const BACKEND_MODULES = `${__dirname}/../../../../../backend/node_modules`;
const backend = (path: string) => require(`${BACKEND_MODULES}/${path}`);
/** Parity checks against the NestJS libraries run while backend/ exists. */
const hasBackend = (() => {
  try {
    require.resolve(`${BACKEND_MODULES}/@nestjs/throttler/package.json`);
    return true;
  } catch {
    return false;
  }
})();
const parity = hasBackend ? it : it.skip;

const ctx = {
  url: '/api/v1/x',
  method: 'POST',
  requestId: 'req-1',
  headers: new Headers({ authorization: 'Bearer secret' }),
  query: {},
  params: {},
};

describe('i18n', () => {
  it('translates in the request language, falls back to English, then to the given text', () => {
    requestContextStorage.run({ lang: 'fr' }, () => {
      expect(t('common.errors.internalServerError', 'Internal server error')).not.toBe(
        'Internal server error'
      );
      expect(t('common.does.not.exist', 'Fallback')).toBe('Fallback');
    });
    requestContextStorage.run({ lang: 'de' }, () => {
      // Unknown language: English translation.
      expect(t('common.errors.internalServerError', 'x')).toBe(
        requestContextStorage.run({ lang: 'en' }, () => t('common.errors.internalServerError', 'y'))
      );
    });
    // No request context (cron, startup): the fallback text.
    expect(t('common.errors.internalServerError', 'Plain')).toBe('Plain');
  });

  it('resolves the language like nestjs-i18n: ?lang, Accept-Language, x-lang, en', () => {
    const r = (q: string, h: Record<string, string>) =>
      resolveRequestLanguage(new URL(`http://x/api${q}`), new Headers(h));
    expect(r('?lang=fr', { 'accept-language': 'en' })).toBe('fr');
    expect(r('', { 'accept-language': 'fr-FR,fr;q=0.9,en;q=0.8' })).toBe('fr');
    expect(r('', { 'accept-language': 'de-DE,en;q=0.5' })).toBe('en');
    expect(r('', { 'accept-language': 'de-DE', 'x-lang': 'fr' })).toBe('fr');
    expect(r('', {})).toBe('en');
  });

  parity('picks from Accept-Language exactly as the backend library does', () => {
    const { pick } = backend('nestjs-i18n/dist/utils/accept-language-parser.js');
    for (const header of ['fr-CA', 'en-GB;q=0.4,fr;q=0.8', 'pt-BR', 'EN', 'fr-Latn-FR', '*']) {
      const expected = pick(['en', 'fr'], header) ?? pick(['en', 'fr'], header, { loose: true });
      const got = resolveRequestLanguage(
        new URL('http://x/'),
        new Headers({ 'accept-language': header })
      );
      expect(got).toBe(expected ?? 'en');
    }
  });
});

describe('client address normalization', () => {
  parity('matches @nestjs/throttler for IPv4, IPv6 subnets, loopback and mapped addresses', () => {
    const { normalizeIp: original } = backend('@nestjs/throttler/dist/ip.js');
    for (const ip of [
      '203.0.113.7',
      '2001:db8:abcd:12:1:2:3:4',
      '2001:db8:abcd:12::99',
      '::1',
      '::ffff:192.0.2.1',
      '64:ff9b::192.0.2.33',
      'fe80::1%eth0',
      'not-an-ip',
    ]) {
      expect(normalizeIp(ip)).toBe(original(ip));
    }
  });
});

describe('rate limiting', () => {
  afterEach(() => jest.useRealTimers());

  it('blocks the request over the limit for the ttl, like @nestjs/throttler', async () => {
    jest.useFakeTimers({ now: 1_000_000 });
    const store = new MemoryThrottleStore();
    for (let i = 1; i <= 3; i++) {
      const r = await store.increment('k', 60_000, 3, 60_000);
      expect(r).toMatchObject({ totalHits: i, isBlocked: false });
    }
    const over = await store.increment('k', 60_000, 3, 60_000);
    expect(over.isBlocked).toBe(true);
    expect(over.timeToBlockExpire).toBe(60);

    jest.setSystemTime(1_000_000 + 30_000);
    expect((await store.increment('k', 60_000, 3, 60_000)).isBlocked).toBe(true);

    jest.setSystemTime(1_000_000 + 60_001);
    const after = await store.increment('k', 60_000, 3, 60_000);
    expect(after).toMatchObject({ isBlocked: false, totalHits: 1 });
  });

  parity('gives the same results as the backend storage for the same sequence', async () => {
    const { ThrottlerStorageService } = backend('@nestjs/throttler/dist/throttler.service.js');
    jest.useFakeTimers({ now: 5_000_000 });
    const original = new ThrottlerStorageService();
    const ours = new MemoryThrottleStore();
    const steps = [0, 100, 200, 300, 400, 20_000, 59_000, 61_000, 125_000, 125_100];
    for (const at of steps) {
      jest.setSystemTime(5_000_000 + at);
      const a = await original.increment('k', 60_000, 3, 60_000, 'default');
      const b = await ours.increment('k', 60_000, 3, 60_000);
      // timeToBlockExpire is only meaningful while blocked (it becomes Retry-After);
      // otherwise its (negative) value depends on when idle records are swept.
      const meaningful = (r: typeof b) => ({
        ...r,
        timeToBlockExpire: r.isBlocked ? r.timeToBlockExpire : null,
      });
      expect(meaningful(b)).toEqual(meaningful(a));
    }
    original.onApplicationShutdown();
  });
});

describe('validation', () => {
  class ContactDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(5)
    name!: string;
  }

  it('returns the transformed DTO', async () => {
    const dto = await validateDto(ContactDto, { name: 'Awa' });
    expect(dto).toBeInstanceOf(ContactDto);
    expect(dto.name).toBe('Awa');
  });

  it('rejects unknown fields and reports every message per field', async () => {
    await expect(validateDto(ContactDto, { name: 'toolong', admin: true })).rejects.toMatchObject({
      response: {
        statusCode: 400,
        message: 'Validation failed',
        errorCode: 'BadRequest',
        errors: {
          name: ['name must be shorter than or equal to 5 characters'],
          admin: ['property admin should not exist'],
        },
      },
    });
  });

  it('validates a missing body as {} (400, not 500)', async () => {
    await expect(validateDto(ContactDto, undefined)).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('error responses', () => {
  it('keeps the HttpException body fields and the error code', () => {
    const r = toErrorResult(new NotFoundException('Shipment not found'), ctx);
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({
      statusCode: 404,
      path: '/api/v1/x',
      method: 'POST',
      message: 'Shipment not found',
      errorCode: 'Not Found',
      requestId: 'req-1',
    });
  });

  it('sets Retry-After for a locked account', () => {
    const r = toErrorResult(new AccountLockedException('Locked', 120), ctx);
    expect(r.status).toBe(401);
    expect(r.headers['Retry-After']).toBe('120');
    expect(r.body.errorCode).toBe('ACCOUNT_LOCKED');
  });

  it('maps Prisma unique violations to 409 with the field', () => {
    const e = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: 'x',
      meta: { target: ['email'] },
    });
    const r = toErrorResult(e, ctx);
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ errorCode: 'DUPLICATE_FIELD', field: 'email' });
  });

  it('never leaks an internal message on a 500', () => {
    const r = toErrorResult(new Error('connect ECONNREFUSED 10.0.0.3:5432'), ctx);
    expect(r.status).toBe(500);
    expect(r.body.message).toBe('Internal server error');
    expect(JSON.stringify(r.body)).not.toContain('ECONNREFUSED');
  });
});
