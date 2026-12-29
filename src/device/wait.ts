import { BadgeError, type Problem } from "./errors";

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const stop = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** Waits for the work, but not longer than the given time. */
export async function within<T>(
  work: Promise<T>,
  ms: number,
  problem: Problem,
  signal?: AbortSignal,
): Promise<T> {
  const timer = new AbortController();
  const stop = signal ? AbortSignal.any([signal, timer.signal]) : timer.signal;
  const limit = sleep(ms, stop).then(() => {
    throw new BadgeError(problem);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    timer.abort();
  }
}

/** Keeps the screen on, phones would pause a long transfer otherwise. */
export async function awake<T>(work: () => Promise<T>): Promise<T> {
  const lock = await navigator.wakeLock?.request("screen").catch(() => undefined);
  try {
    return await work();
  } finally {
    await lock?.release().catch(() => {});
  }
}
