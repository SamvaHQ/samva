/** Resolves after the delay, or as soon as the signal aborts. */
export const sleep = (millis: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, millis);
    signal.addEventListener("abort", done, { once: true });
  });

/** 1, 2, 4 … capped at 30 seconds. */
export const backoffMillis = (attempt: number): number => Math.min(30_000, 1_000 * 2 ** attempt);
