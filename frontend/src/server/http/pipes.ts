import { HttpException, HttpStatus } from './exceptions';

/**
 * @nestjs/common's built-in parameter pipes, same checks and messages. Their
 * errors are Nest's built-in BadRequestException: `{ message, error: 'Bad
 * Request', statusCode: 400 }`.
 */
function badRequest(message: string): HttpException {
  const e = new HttpException(
    { message, error: 'Bad Request', statusCode: HttpStatus.BAD_REQUEST },
    HttpStatus.BAD_REQUEST
  );
  e.name = 'BadRequestException';
  return e;
}

const UUID_ANY = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i;

/** ParseUUIDPipe (any version). */
export function parseUUID(value: unknown): string {
  if (typeof value !== 'string') throw badRequest('The value passed as UUID is not a string');
  if (!UUID_ANY.test(value)) throw badRequest('Validation failed (uuid is expected)');
  return value;
}

/** ParseIntPipe, optionally after DefaultValuePipe(defaultValue). */
export function parseInt10(value: unknown, defaultValue?: number): number {
  if (defaultValue !== undefined && (value === undefined || value === null)) return defaultValue;
  if (!(
    ['string', 'number'].includes(typeof value) &&
    /^-?\d+$/.test(String(value)) &&
    isFinite(Number(value))
  )) {
    throw badRequest('Validation failed (numeric string is expected)');
  }
  return parseInt(String(value), 10);
}

/** ParseEnumPipe(enum, { optional }). */
export function parseEnum<T extends Record<string, string | number>>(
  enumType: T,
  value: unknown,
  options: { optional?: boolean } = {}
): T[keyof T] | undefined {
  if ((value === undefined || value === null) && options.optional) return undefined;
  const values = Object.keys(enumType)
    .filter(key => {
      const v = enumType[key];
      return !(typeof v === 'string' && typeof enumType[v] === 'number');
    })
    .map(key => enumType[key]);
  if (!values.includes(value as T[keyof T]))
    throw badRequest('Validation failed (enum string is expected)');
  return value as T[keyof T];
}
