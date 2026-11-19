/**
 * The handful of @nestjs/common symbols the ported services use, mapped to
 * their equivalents in this app. Keeps the business code of the backend
 * unchanged (same constructors, same exceptions, same lifecycle hooks).
 */
import 'reflect-metadata';
import { logger as appLogger } from '../logging/logger';

export { Injectable, Inject, Optional } from './di';
export { HttpStatus, HttpException, ServiceUnavailableException } from '../http/exceptions';

/** A class reference (backend: `Type<T>` from @nestjs/common). */

export type Type<T = unknown> = new (...args: any[]) => T;

/**
 * Attaches metadata to a class or method (backend: `SetMetadata`). The route
 * handlers declare their options explicitly; this keeps the backend's marker
 * decorators usable and readable with `Reflect.getMetadata(key, target)`.
 */
export function SetMetadata<V = unknown>(key: string | symbol, value: V) {
  const decorator = (
    target: object,
    _propertyKey?: string | symbol,
    descriptor?: PropertyDescriptor
  ) => {
    if (descriptor) Reflect.defineMetadata(key, value, descriptor.value);
    else Reflect.defineMetadata(key, value, target);
    return descriptor ?? target;
  };
  decorator.KEY = key;
  return decorator as ClassDecorator & MethodDecorator & { KEY: string | symbol };
}

/** Applies several decorators as one (backend: `applyDecorators`). */
export function applyDecorators(
  ...decorators: Array<ClassDecorator | MethodDecorator | PropertyDecorator>
) {
  return (target: object, propertyKey?: string | symbol, descriptor?: PropertyDescriptor) => {
    for (const d of decorators) {
      if (descriptor) (d as MethodDecorator)(target, propertyKey as string | symbol, descriptor);
      else if (propertyKey !== undefined) (d as PropertyDecorator)(target, propertyKey);
      else (d as ClassDecorator)(target as never);
    }
  };
}

/** Lifecycle hooks: run once when the singleton is created (see core/lifecycle). */
export interface OnModuleInit {
  onModuleInit(): unknown;
}
export interface OnModuleDestroy {
  onModuleDestroy(): unknown;
}

/** @nestjs/common's Logger used with a context name (`new Logger('Sms')`). */
export class Logger {
  constructor(private readonly context?: string) {}

  log(message: string): void {
    appLogger.log(message, this.context);
  }

  warn(message: string): void {
    appLogger.warn(message, this.context);
  }

  error(message: string, trace?: string): void {
    appLogger.error(message, trace, this.context);
  }

  debug(message: string): void {
    appLogger.debug(message, this.context);
  }

  verbose(message: string): void {
    appLogger.verbose(message, this.context);
  }
}
