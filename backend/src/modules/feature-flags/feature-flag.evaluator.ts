/**
 * Feature-flag resolution — pure, dependency-free logic (no DB, no Nest).
 *
 * Kept separate from the service so the resolution rules can be unit-tested in
 * isolation. Two dimensions, resolved as a hierarchy override:
 *
 *   1. Global default (`enabled`) — the flag's baseline for everyone.
 *   2. Per-account override — forces the flag ON or OFF for one account,
 *      winning over the global default. This is the "OFF for everyone, ON for
 *      these test users" beta case.
 *
 * Hierarchy: keys are dot-namespaced. "billing" is a module; "billing.invoices"
 * is a sub-feature of it. A sub-feature is effectively ON only when it AND every
 * ancestor module that actually exists resolve ON — turning a module OFF turns
 * all its sub-features OFF, unless a sub-feature/module override re-enables it
 * for the account.
 */

export interface EvaluableFlag {
  key: string;
  /** Global default. */
  enabled: boolean;
}

export interface EvaluableOverride {
  key: string;
  /** Forced value for the account this set of overrides belongs to. */
  enabled: boolean;
}

/**
 * "a.b.c" → ["a", "a.b", "a.b.c"] — the flag itself plus every ancestor module
 * key, root first.
 */
export function ancestorChain(key: string): string[] {
  const chain: string[] = [];
  let acc = '';
  for (const segment of key.split('.')) {
    acc = acc ? `${acc}.${segment}` : segment;
    chain.push(acc);
  }
  return chain;
}

/**
 * Resolve the effective state of a single flag for one account.
 *
 * @param key       the flag being evaluated
 * @param flags     all known flag definitions, keyed by flag key
 * @param overrides this account's overrides, keyed by flag key
 */
export function resolveFlag(
  key: string,
  flags: Map<string, EvaluableFlag>,
  overrides: Map<string, EvaluableOverride>,
): boolean {
  // Unknown feature → OFF (fail-safe). A route gated on a flag that does not
  // exist stays closed rather than silently open.
  if (!flags.has(key)) return false;

  for (const ancestorKey of ancestorChain(key)) {
    const flag = flags.get(ancestorKey);
    if (!flag) continue; // ancestor is not a defined flag → not a gate
    const override = overrides.get(ancestorKey);
    const effective = override ? override.enabled : flag.enabled;
    if (!effective) return false;
  }
  return true;
}

/**
 * Resolve every known flag for one account → `{ key: enabled }`. This is the
 * payload the frontend reads from `GET /features` to show/hide modules.
 */
export function resolveAll(
  flags: EvaluableFlag[],
  overrides: EvaluableOverride[],
): Record<string, boolean> {
  const flagMap = new Map(flags.map((f) => [f.key, f]));
  const overrideMap = new Map(overrides.map((o) => [o.key, o]));
  const result: Record<string, boolean> = {};
  for (const flag of flags) {
    result[flag.key] = resolveFlag(flag.key, flagMap, overrideMap);
  }
  return result;
}
