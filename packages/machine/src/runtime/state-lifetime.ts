/** Longest delay `setTimeout` supports; anything larger fires immediately. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * Owns the timers and cleanups that live as long as one machine state. Each
 * external transition starts a new epoch, which ends everything scheduled
 * during the previous one.
 */
export class StateLifetime {
  private readonly activeTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly cleanups = new Set<() => void>();
  private currentEpoch = 0;

  get epoch(): number {
    return this.currentEpoch;
  }

  isCurrent(epoch: number): boolean {
    return this.currentEpoch === epoch;
  }

  invalidate(): number {
    this.currentEpoch += 1;
    this.clear();
    return this.currentEpoch;
  }

  onInvalidate(expectedEpoch: number, cleanup: () => void): void {
    if (!this.isCurrent(expectedEpoch)) {
      cleanup();
      return;
    }
    this.cleanups.add(cleanup);
  }

  schedule(delay: number, expectedEpoch: number, callback: () => void): void {
    const timer = setTimeout(() => {
      this.activeTimers.delete(timer);
      if (!this.isCurrent(expectedEpoch)) return;
      if (delay > MAX_TIMEOUT_MS) {
        this.schedule(delay - MAX_TIMEOUT_MS, expectedEpoch, callback);
        return;
      }
      callback();
    }, Math.min(delay, MAX_TIMEOUT_MS));
    this.activeTimers.add(timer);
  }

  clear(): void {
    for (const timer of this.activeTimers) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
    for (const cleanup of this.cleanups) {
      cleanup();
    }
    this.cleanups.clear();
  }
}
