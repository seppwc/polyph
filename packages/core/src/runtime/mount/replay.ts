import type { TraceEvent } from "@polyph/machine";
import type { ComponentRuntimeRecord } from "../registry/registry";

export class TraceReplayer {
  replay(
    components: ReadonlySet<ComponentRuntimeRecord>,
    events: ReadonlyArray<TraceEvent<any, any>>,
  ): void {
    const root = Array.from(components)[0];
    if (!root) return;
    for (const ev of events) {
      if (
        ev.type === "transition" &&
        ev.event !== "invoke.done" &&
        ev.event !== "invoke.error" &&
        !ev.event.startsWith("after:")
      ) {
        root.send(ev.event, ev.payload);
      }
    }
  }
}
