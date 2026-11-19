import {
  ancestorChain,
  resolveAll,
  resolveFlag,
  EvaluableFlag,
  EvaluableOverride,
} from '@/server/modules/feature-flags/feature-flag.evaluator';

const flagMap = (flags: EvaluableFlag[]) => new Map(flags.map((f) => [f.key, f]));
const overrideMap = (o: EvaluableOverride[]) => new Map(o.map((x) => [x.key, x]));

describe('feature-flag.evaluator', () => {
  describe('ancestorChain', () => {
    it('expands a dotted key into the root-first chain', () => {
      expect(ancestorChain('billing.invoices.export')).toEqual([
        'billing',
        'billing.invoices',
        'billing.invoices.export',
      ]);
    });

    it('returns a single-element chain for a module key', () => {
      expect(ancestorChain('beta')).toEqual(['beta']);
    });
  });

  describe('resolveFlag', () => {
    it('returns false for an unknown flag (fail-safe)', () => {
      expect(resolveFlag('ghost', flagMap([]), overrideMap([]))).toBe(false);
    });

    it('uses the global default when there is no override', () => {
      const flags = flagMap([{ key: 'beta', enabled: true }]);
      expect(resolveFlag('beta', flags, overrideMap([]))).toBe(true);
    });

    it('lets a per-account override turn a globally-OFF flag ON', () => {
      const flags = flagMap([{ key: 'beta', enabled: false }]);
      const overrides = overrideMap([{ key: 'beta', enabled: true }]);
      expect(resolveFlag('beta', flags, overrides)).toBe(true);
    });

    it('lets a per-account override turn a globally-ON flag OFF', () => {
      const flags = flagMap([{ key: 'beta', enabled: true }]);
      const overrides = overrideMap([{ key: 'beta', enabled: false }]);
      expect(resolveFlag('beta', flags, overrides)).toBe(false);
    });

    it('disables a sub-feature when its module is OFF (hierarchy)', () => {
      const flags = flagMap([
        { key: 'beta', enabled: false },
        { key: 'beta.new-dashboard', enabled: true },
      ]);
      expect(resolveFlag('beta.new-dashboard', flags, overrideMap([]))).toBe(false);
    });

    it('enables a sub-feature only when module AND sub are ON', () => {
      const flags = flagMap([
        { key: 'beta', enabled: true },
        { key: 'beta.new-dashboard', enabled: true },
      ]);
      expect(resolveFlag('beta.new-dashboard', flags, overrideMap([]))).toBe(true);
    });

    it('re-enables a sub-feature for a user when the module is overridden ON for them', () => {
      // Module OFF globally, sub ON globally, but this user has a module override ON.
      const flags = flagMap([
        { key: 'beta', enabled: false },
        { key: 'beta.new-dashboard', enabled: true },
      ]);
      const overrides = overrideMap([{ key: 'beta', enabled: true }]);
      expect(resolveFlag('beta.new-dashboard', flags, overrides)).toBe(true);
    });

    it('keeps a sub-feature OFF if the sub override is ON but the module stays OFF', () => {
      const flags = flagMap([
        { key: 'beta', enabled: false },
        { key: 'beta.new-dashboard', enabled: false },
      ]);
      const overrides = overrideMap([{ key: 'beta.new-dashboard', enabled: true }]);
      expect(resolveFlag('beta.new-dashboard', flags, overrides)).toBe(false);
    });

    it('does not gate on ancestor keys that are not defined flags', () => {
      // "a.b" exists but "a" is not a flag → only "a.b" gates.
      const flags = flagMap([{ key: 'a.b', enabled: true }]);
      expect(resolveFlag('a.b', flags, overrideMap([]))).toBe(true);
    });
  });

  describe('resolveAll', () => {
    it('produces the full { key: enabled } map for a user', () => {
      const result = resolveAll(
        [
          { key: 'beta', enabled: false },
          { key: 'beta.new-dashboard', enabled: true },
          { key: 'beta.ai-assistant', enabled: true },
        ],
        // this user is a test user for the dashboard beta only
        [{ key: 'beta', enabled: true }],
      );
      expect(result).toEqual({
        beta: true,
        'beta.new-dashboard': true,
        'beta.ai-assistant': true,
      });
    });

    it('reflects the closed-beta default (everything off) for a user with no overrides', () => {
      const result = resolveAll(
        [
          { key: 'beta', enabled: false },
          { key: 'beta.new-dashboard', enabled: true },
        ],
        [],
      );
      expect(result).toEqual({ beta: false, 'beta.new-dashboard': false });
    });
  });
});
