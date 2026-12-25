export const DEFAULT_MAX_TRACE_LENGTH = 500;

/** Keeps the most recent entries and drops the oldest beyond `maxLength`. */
export class BoundedLog<Entry> {
  private readonly buffer: Entry[] = [];

  constructor(private readonly maxLength = DEFAULT_MAX_TRACE_LENGTH) {}

  push(entry: Entry): void {
    this.buffer.push(entry);
    if (this.buffer.length > this.maxLength) {
      this.buffer.shift();
    }
  }

  entries(): ReadonlyArray<Entry> {
    return this.buffer.slice();
  }
}
