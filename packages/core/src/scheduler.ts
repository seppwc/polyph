import { batch } from "solid-js";

const pendingUpdates: Array<() => void> = [];
const postFlushHooks = new Set<() => void>();
const flushWaiters: Array<() => void> = [];
let flushScheduled = false;
let flushing = false;

export function isFlushPending(): boolean {
  return flushScheduled || pendingUpdates.length > 0;
}

export function registerPostFlush(hook: () => void): () => void {
  postFlushHooks.add(hook);
  return () => {
    postFlushHooks.delete(hook);
  };
}

export function flushSync(): void {
  if (flushing) {
    return;
  }
  flushing = true;
  flushScheduled = false;

  try {
    let iterations = 0;
    while (pendingUpdates.length > 0) {
      iterations += 1;
      if (iterations > 100) {
        pendingUpdates.length = 0;
        throw new Error(
          "POLYPH_SCHEDULER: Exceeded maximum microtask flush iterations (100).",
        );
      }
      const queue = pendingUpdates.splice(0, pendingUpdates.length);
      batch(() => {
        for (const fn of queue) {
          fn();
        }
      });
    }

    for (const hook of Array.from(postFlushHooks)) {
      hook();
    }
  } finally {
    flushing = false;
    const waiters = flushWaiters.splice(0, flushWaiters.length);
    for (const resolve of waiters) {
      resolve();
    }
  }
}

export function scheduleUpdate(fn: () => void): void {
  pendingUpdates.push(fn);
  if (!flushScheduled && !flushing) {
    flushScheduled = true;
    queueMicrotask(() => {
      flushSync();
    });
  }
}

export function flush(): Promise<void> {
  if (!flushScheduled && pendingUpdates.length === 0 && !flushing) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    flushWaiters.push(resolve);
    if (!flushScheduled && !flushing && pendingUpdates.length > 0) {
      flushScheduled = true;
      queueMicrotask(() => {
        flushSync();
      });
    }
  });
}
