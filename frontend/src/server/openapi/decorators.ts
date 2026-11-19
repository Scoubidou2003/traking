import 'reflect-metadata';
import { getMetadataStorage, IsOptional } from 'class-validator';
// class-transformer keeps its decorator metadata in this storage (no public API).
import { defaultMetadataStorage } from 'class-transformer/cjs/storage';
import type { Constructor } from '../core/di';

/**
 * OpenAPI annotations of the DTOs — the subset of @nestjs/swagger the backend
 * DTOs use, with the same names, so the DTO files stay unchanged. The
 * metadata feeds the /docs generator (server/openapi/document.ts).
 */
export interface ApiPropertyOptions {
  description?: string;
  example?: unknown;
  required?: boolean;
  type?: unknown;
  enum?: unknown;
  enumName?: string;
  isArray?: boolean;
  format?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  nullable?: boolean;
  items?: unknown;
  [key: string]: unknown;
}

export const API_PROPERTIES = Symbol.for('hexatrace:openapi:properties');

function addProperty(target: object, key: string | symbol, options: ApiPropertyOptions): void {
  const cls = (target as { constructor: Constructor }).constructor;
  const own: Map<string, ApiPropertyOptions> =
    Reflect.getOwnMetadata(API_PROPERTIES, cls) ?? new Map();
  own.set(String(key), options);
  Reflect.defineMetadata(API_PROPERTIES, own, cls);
}

/** Declared OpenAPI properties of a DTO class, inherited ones included. */
export function apiPropertiesOf(cls: Constructor): Map<string, ApiPropertyOptions> {
  const chain: Constructor[] = [];
  for (let c: unknown = cls; c && c !== Object; c = Object.getPrototypeOf(c)) {
    chain.unshift(c as Constructor);
  }
  const out = new Map<string, ApiPropertyOptions>();
  for (const c of chain) {
    const own: Map<string, ApiPropertyOptions> | undefined = Reflect.getOwnMetadata(
      API_PROPERTIES,
      c
    );
    own?.forEach((v, k) => out.set(k, v));
  }
  return out;
}

export function ApiProperty(options: ApiPropertyOptions = {}): PropertyDecorator {
  return (target, key) => addProperty(target, key, { required: true, ...options });
}

export function ApiPropertyOptional(options: ApiPropertyOptions = {}): PropertyDecorator {
  return (target, key) => addProperty(target, key, { ...options, required: false });
}

/** Extra schemas to document (backend: @ApiExtraModels). */
export const EXTRA_MODELS = Symbol.for('hexatrace:openapi:extra-models');
export function ApiExtraModels(...models: Constructor[]): ClassDecorator & MethodDecorator {
  return ((target: object) => {
    const existing: Constructor[] = Reflect.getOwnMetadata(EXTRA_MODELS, target) ?? [];
    Reflect.defineMetadata(EXTRA_MODELS, [...existing, ...models], target);
  }) as ClassDecorator & MethodDecorator;
}

/** Documented 200 response of an operation (backend: @ApiOkResponse). */
export const API_OK_RESPONSE = Symbol.for('hexatrace:openapi:ok-response');
export function ApiOkResponse(
  options: Record<string, unknown> = {}
): MethodDecorator & ClassDecorator {
  return ((target: object, _key?: string | symbol, descriptor?: PropertyDescriptor) => {
    Reflect.defineMetadata(API_OK_RESPONSE, options, descriptor ? descriptor.value : target);
  }) as MethodDecorator & ClassDecorator;
}

export function getSchemaPath(model: Constructor | string): string {
  return `#/components/schemas/${typeof model === 'string' ? model : model.name}`;
}

// --- PartialType (as @nestjs/swagger / @nestjs/mapped-types) -------------------

type TransformStorageKey =
  '_excludeMetadatas' | '_exposeMetadatas' | '_transformMetadatas' | '_typeMetadatas';

function inheritValidationMetadata(parent: Constructor, target: Constructor): string[] {
  const storage = getMetadataStorage();
  const metadata = storage.getTargetValidationMetadatas(parent, '', false, false);
  return metadata.map(value => {
    const originalType = Reflect.getMetadata('design:type', parent.prototype, value.propertyName);
    if (originalType) {
      Reflect.defineMetadata('design:type', originalType, target.prototype, value.propertyName);
    }
    storage.addValidationMetadata({ ...value, target } as typeof value);
    return value.propertyName;
  });
}

function inheritTransformationMetadata(parent: Constructor, target: Constructor): void {
  const keys: TransformStorageKey[] = [
    '_excludeMetadatas',
    '_exposeMetadatas',
    '_transformMetadatas',
    '_typeMetadatas',
  ];
  const storage = defaultMetadataStorage as unknown as Record<
    TransformStorageKey,
    Map<unknown, Map<string, unknown>>
  >;
  for (const key of keys) {
    const metadataMap = storage[key];
    for (let p: unknown = parent; p && p !== Object; p = Object.getPrototypeOf(p)) {
      const parentMetadata = metadataMap.get(p);
      if (!parentMetadata) continue;
      const entries = [...parentMetadata.entries()].map(([k, m]) => [
        k,
        Array.isArray(m) ? m.map(item => ({ ...item, target })) : { ...(m as object), target },
      ]) as [string, unknown][];
      const existing = metadataMap.get(target);
      if (existing) {
        const merged = new Map(existing);
        for (const [k, v] of entries) {
          const prev = merged.get(k);
          if (prev !== undefined && Array.isArray(prev)) prev.push(...(Array.isArray(v) ? v : [v]));
          else merged.set(k, v);
        }
        metadataMap.set(target, merged);
      } else {
        metadataMap.set(target, new Map(entries));
      }
    }
  }
}

/** All the properties of `classRef`, made optional, with their validation rules. */
export function PartialType<T>(classRef: Constructor<T>): Constructor<Partial<T>> {
  class PartialClassType {
    constructor() {
      try {
        const temp = new classRef() as Record<string, unknown>;
        for (const name of Object.getOwnPropertyNames(temp)) {
          if (
            typeof temp[name] !== 'undefined' &&
            typeof (this as Record<string, unknown>)[name] === 'undefined'
          ) {
            (this as Record<string, unknown>)[name] = temp[name];
          }
        }
      } catch {
        // Same as mapped-types: initializers are best effort.
      }
    }
  }
  const keys = inheritValidationMetadata(classRef, PartialClassType);
  inheritTransformationMetadata(classRef, PartialClassType);
  for (const key of new Set(keys)) IsOptional()(PartialClassType.prototype, key);

  // Documentation: same properties, all optional.
  const docs = apiPropertiesOf(classRef);
  const partialDocs = new Map([...docs].map(([k, v]) => [k, { ...v, required: false }]));
  Reflect.defineMetadata(API_PROPERTIES, partialDocs, PartialClassType);

  Object.defineProperty(PartialClassType, 'name', { value: `Partial${classRef.name}` });
  return PartialClassType as Constructor<Partial<T>>;
}
