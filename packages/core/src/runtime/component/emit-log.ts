import { BoundedLog } from "../mount/bounded-log";
import type { EmittedRecord } from "../registry/registry";

/** Calls a component's event props and remembers what it emitted. */
export class EmitLog {
  private readonly log = new BoundedLog<EmittedRecord>();

  constructor(private readonly rawProps: Record<string, unknown>) {}

  readonly emit = (event: string, payload?: unknown): void => {
    this.log.push({ event, payload, timestamp: Date.now() });
    const handler = this.rawProps[event];
    if (typeof handler === "function") {
      handler(payload);
    }
  };

  entries(): ReadonlyArray<EmittedRecord> {
    return this.log.entries();
  }
}
