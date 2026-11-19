'use client';

import { useTranslations } from 'next-intl';
import type { Messages } from '@/locales/types/types';

type NestedNamespaces = {
  [K in keyof Messages & string]: {
    [NK in keyof Messages[K] & string]: Messages[K][NK] extends Record<string, unknown>
      ? `${K}.${NK}`
      : never;
  }[keyof Messages[K] & string];
}[keyof Messages & string];

type MessageNamespace = keyof Messages | NestedNamespaces;

type ResolvedAt<NS extends MessageNamespace> = NS extends keyof Messages
  ? Messages[NS]
  : NS extends `${infer Top}.${infer Rest}`
    ? Top extends keyof Messages
      ? Rest extends keyof Messages[Top]
        ? Messages[Top][Rest]
        : never
      : never
    : never;

export function useText<T extends MessageNamespace>(namespace: T) {
  const t = useTranslations(namespace as string);

  return (key: keyof ResolvedAt<T> & string) => {
    return t(key as string);
  };
}
