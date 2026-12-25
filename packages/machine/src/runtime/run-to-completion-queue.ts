/**
 * Runs tasks one at a time. A task submitted while another is running waits
 * until the running task has finished.
 */
export class RunToCompletionQueue {
  private readonly pending: Array<() => void> = [];
  private running = false;

  /**
   * Runs `task` now and returns its result, then drains whatever it queued.
   * While another task is running, queues `task` and returns `whenQueued`.
   */
  run<Result>(task: () => Result, whenQueued: Result): Result {
    if (this.running) {
      this.pending.push(task);
      return whenQueued;
    }

    this.running = true;
    try {
      return task();
    } finally {
      this.drain();
    }
  }

  /**
   * Runs `task` now if nothing is waiting; otherwise queues it behind the
   * waiting tasks. Call only from within a running task.
   */
  runAfterPending(task: () => void): void {
    if (this.pending.length === 0) {
      task();
      return;
    }
    this.pending.push(task);
  }

  private drain(): void {
    const next = this.pending.shift();
    if (!next) {
      this.running = false;
      return;
    }
    try {
      next();
    } finally {
      this.drain();
    }
  }
}
