export interface RetryOptions {
  /** Total attempts including the first (default 3). */
  attempts?: number;
  /** Base delay before the first retry, in ms (default 200). */
  delayMs?: number;
  /** Exponential backoff multiplier (default 2). */
  factor?: number;
  /** Called before each retry with the attempt index (1-based) and the error. */
  onRetry?: (attempt: number, error: unknown) => void;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run `fn`, retrying on rejection with exponential backoff. Rethrows the last
 * error once attempts are exhausted. Use for transient I/O (SMTP, SMS) — not
 * for non-idempotent operations where a duplicate side effect is unacceptable.
 */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, opts.attempts ?? 3);
  const base = opts.delayMs ?? 200;
  const factor = opts.factor ?? 2;
  let lastError: unknown;

  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (i < attempts - 1) {
        opts.onRetry?.(i + 1, error);
        await sleep(base * Math.pow(factor, i));
      }
    }
  }
  throw lastError;
}
