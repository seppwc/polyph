import type { TraceEvent } from "@polyph/machine";
import type { EachVerifyRecord } from "../primitives/each";
import type { ComponentRuntimeRecord } from "./component";

export interface VerifyResult {
  readonly ok: true;
  readonly checkedNodes: number;
  readonly checkedEachLists: number;
  readonly checkedComponents: number;
}

export class DomConsistencyVerifier {
  verify(
    container: Element,
    components: ReadonlySet<ComponentRuntimeRecord>,
    eachRecords: ReadonlySet<EachVerifyRecord>,
  ): VerifyResult {
    if (!(container instanceof Node)) {
      throw new Error(
        "POLYPH_VERIFY: Mount container is not a valid DOM Node.",
      );
    }

    let checkedNodes = 0;
    let checkedEachLists = 0;

    for (const record of eachRecords) {
      const keys = record.getKeys();
      const seenKeys = new Set<string | number>();
      for (const k of keys) {
        if (seenKeys.has(k)) {
          throw new Error(
            `POLYPH_VERIFY: Duplicate key "${String(k)}" detected in <Each> after flush.`,
          );
        }
        seenKeys.add(k);
      }

      const nodes = record.getExpectedNodes();
      if (nodes.length > 0) {
        checkedEachLists += 1;
        let prev: Node | null = null;
        for (const node of nodes) {
          checkedNodes += 1;
          if (!container.contains(node)) {
            throw new Error(
              "POLYPH_VERIFY: <Each> expected DOM node is detached from mount container after flush.",
            );
          }
          if (prev !== null) {
            const pos = prev.compareDocumentPosition(node);
            // Node.DOCUMENT_POSITION_FOLLOWING === 4
            if ((pos & 4) === 0) {
              throw new Error(
                "POLYPH_VERIFY: <Each> DOM node order does not match keyed item order after flush.",
              );
            }
          }
          prev = node;
        }
      }
    }

    let checkedComponents = 0;
    for (const comp of components) {
      checkedComponents += 1;
      if (comp.isDisposed()) {
        throw new Error(
          `POLYPH_VERIFY: Component "${comp.name}" is still registered after disposal.`,
        );
      }
    }

    return {
      ok: true,
      checkedNodes,
      checkedEachLists,
      checkedComponents,
    };
  }
}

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
