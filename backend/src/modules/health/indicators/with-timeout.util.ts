/**
 * Bounds a health check.
 *
 * An indicator that hangs hangs the whole health response, and the probe then
 * reports a useless transport timeout instead of the actionable
 * `{ smtp: down }`. Every indicator in this module wraps its round-trip here.
 */
export function withTimeout<T>(promise: PromiseLike<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    // Without unref the pending timer keeps the event loop alive and Jest
    // reports "a worker process failed to exit gracefully" on every spec run.
    timer.unref?.();
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        // Driver rejections are Errors in practice; wrap anything else so the
        // rejection reason always carries a stack.
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}
