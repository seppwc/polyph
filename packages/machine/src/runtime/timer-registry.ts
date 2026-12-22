export class TimerRegistry {
  private readonly activeTimers = new Set<ReturnType<typeof setTimeout>>();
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

  schedule(delay: number, expectedEpoch: number, callback: () => void): void {
    const timer = setTimeout(() => {
      this.activeTimers.delete(timer);
      if (!this.isCurrent(expectedEpoch)) return;
      callback();
    }, delay);
    this.activeTimers.add(timer);
  }

  clear(): void {
    for (const timer of this.activeTimers) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
  }
}
