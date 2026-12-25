import type { TraceEvent } from "@polyph/machine";
import type { QueryCacheEvent, QueryCachePort } from "@polyph/query";
import type { NavTraceEvent } from "@polyph/router";
import type { MountRegistryState } from "../registry/registry";
import { BoundedLog } from "./bounded-log";
import { DomWriteTracker, type DomWriteTraceEvent } from "./dom-trace";

export type AppTraceEvent =
  | (TraceEvent<any, any> & {
      readonly store?: string;
      readonly component?: string;
      readonly componentIndex?: number;
    })
  | QueryCacheEvent
  | NavTraceEvent
  | DomWriteTraceEvent;

/** Records query and DOM activity and merges it with the app's other traces. */
export class TraceCollector {
  private readonly queryEvents: BoundedLog<QueryCacheEvent>;
  private readonly unsubscribeQueries: (() => void) | undefined;
  private domTracker: DomWriteTracker | undefined;

  constructor(
    private readonly registryState: MountRegistryState,
    queryCache: QueryCachePort,
    private readonly maxLength?: number,
  ) {
    this.queryEvents = new BoundedLog(maxLength);
    this.unsubscribeQueries = queryCache.subscribeEvents?.((event) => {
      this.queryEvents.push(event);
    });
  }

  trackDom(container: Element): void {
    this.domTracker = new DomWriteTracker(container, this.maxLength);
  }

  collect(): ReadonlyArray<AppTraceEvent> {
    const { components, storeRefCounts, getActiveRouter } = this.registryState;
    const events: AppTraceEvent[] = [];
    const nameCounts = new Map<string, number>();
    for (const comp of components) {
      const componentIndex = nameCounts.get(comp.name) ?? 0;
      nameCounts.set(comp.name, componentIndex + 1);
      for (const event of comp.trace()) {
        events.push({ ...event, component: comp.name, componentIndex });
      }
    }
    for (const storeInst of storeRefCounts.keys()) {
      for (const event of storeInst.trace()) {
        events.push({ ...event, store: storeInst.name });
      }
    }
    events.push(...(getActiveRouter()?.navTrace?.() ?? []));
    events.push(...this.queryEvents.entries());
    events.push(...(this.domTracker?.drain() ?? []));
    return events.sort((a, b) => a.timestamp - b.timestamp);
  }

  dispose(): void {
    this.unsubscribeQueries?.();
    this.domTracker?.disconnect();
  }
}
