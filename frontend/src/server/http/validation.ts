import 'reflect-metadata';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { BadRequestException } from './exceptions';

export type DtoClass<T> = ClassConstructor<T>;

/**
 * Validates and transforms a payload into a DTO instance — a port of the
 * backend's global ValidationPipe, with the same options: unknown fields are
 * rejected, every declared property is validated, inputs never echoed back,
 * a missing body validated as {} (400 with per-field messages, not a 500).
 */
export async function validateDto<T extends object>(dto: DtoClass<T>, value: unknown): Promise<T> {
  const payload = value ?? {};
  const object = plainToInstance(dto, payload, {
    enableImplicitConversion: false,
    excludeExtraneousValues: false,
    exposeDefaultValues: true,
  }) as T;

  const errors = await validate(object, {
    whitelist: true,
    forbidNonWhitelisted: true,
    skipMissingProperties: false,
    validationError: { target: false, value: false },
  });
  if (errors.length > 0) {
    throw new BadRequestException('Validation failed', formatValidationErrors(errors));
  }
  return object;
}

function formatValidationErrors(
  errors: ValidationError[],
  parentPath = ''
): Record<string, string[]> {
  const formatted: Record<string, string[]> = {};
  for (const error of errors) {
    const propertyPath = parentPath ? `${parentPath}.${error.property}` : error.property;
    if (error.constraints) formatted[propertyPath] = Object.values(error.constraints);
    if (error.children?.length) {
      Object.assign(formatted, formatValidationErrors(error.children, propertyPath));
    }
  }
  return formatted;
}
