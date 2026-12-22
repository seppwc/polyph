import type { MachineSnapshot, TraceEvent } from "@polyph/machine";
import type {
  RouteMatch,
  RouteRef,
  RouterStoreCtx,
  RouterStoreEvent,
  RouterStoreInstance,
  RouterStoreState,
} from "./types";

export function toStoreState(match: RouteMatch): RouterStoreState {
  return match.isNotFound ? "notFound" : "ready";
}

export function toStoreCtx(match: RouteMatch): RouterStoreCtx {
  return Object.freeze({
    name: match.name,
    path: match.path,
    pathname: match.pathname,
    params: Object.freeze({ ...match.params }),
    search: Object.freeze({ ...match.search }),
    matched: Object.freeze(match.matched.map((m) => m.name)),
  });
}

export interface RouterStoreOptions {
  readonly initialMatch: RouteMatch;
  readonly maxTraceLength?: number;
  readonly clock?: () => number;
  readonly onTrace?: (event: TraceEvent<RouterStoreCtx, RouterStoreState>) => void;
  readonly onNavigate: (to: RouteRef<any, any, any>) => void;
  readonly onStop?: () => void;
}

export interface InternalRouterStore {
  readonly instance: RouterStoreInstance;
  commit(match: RouteMatch): void;
}

export function createRouterStore(
  options: RouterStoreOptions,
): InternalRouterStore {
  const maxTraceLength = options.maxTraceLength ?? 500;
  const clock = options.clock ?? (() => Date.now());
  const listeners = new Set<
    (snapshot: MachineSnapshot<RouterStoreCtx, RouterStoreState>) => void
  >();
  const traceLog: Array<TraceEvent<RouterStoreCtx, RouterStoreState>> = [];

  let currentState: RouterStoreState = toStoreState(options.initialMatch);
  let currentCtx: RouterStoreCtx = toStoreCtx(options.initialMatch);
  let destroyed = false;

  function recordTrace(
    event: TraceEvent<RouterStoreCtx, RouterStoreState>,
  ): void {
    traceLog.push(event);
    if (traceLog.length > maxTraceLength) {
      traceLog.shift();
    }
    options.onTrace?.(event);
  }

  recordTrace({
    type: "init",
    state: currentState,
    ctx: currentCtx,
    timestamp: clock(),
  });

  const instance: RouterStoreInstance = {
    name: "router",
    get state() {
      return currentState;
    },
    get ctx() {
      return currentCtx;
    },
    send(event: RouterStoreEvent | (string & {}), payload?: unknown) {
      if (destroyed) return false;
      if (event === "navigate") {
        options.onNavigate(payload as RouteRef<any, any, any>);
        return true;
      }
      return false;
    },
    on(event: RouterStoreEvent | (string & {})) {
      return (payload?: unknown) => {
        instance.send(event, payload);
      };
    },
    can(event: RouterStoreEvent | (string & {})) {
      return !destroyed && event === "navigate";
    },
    snapshot() {
      return {
        state: currentState,
        ctx: currentCtx,
      };
    },
    trace() {
      return traceLog.slice();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    stop() {
      if (destroyed) return;
      destroyed = true;
      options.onStop?.();
      listeners.clear();
    },
  };

  return {
    instance,
    commit(nextMatch: RouteMatch) {
      if (destroyed) return;
      const prevState = currentState;
      currentState = toStoreState(nextMatch);
      currentCtx = toStoreCtx(nextMatch);

      recordTrace({
        type: "transition",
        event: "navigate",
        from: prevState,
        to: currentState,
        payload: { name: nextMatch.name, path: nextMatch.path },
        ctx: currentCtx,
        timestamp: clock(),
      });

      const snap: MachineSnapshot<RouterStoreCtx, RouterStoreState> = {
        state: currentState,
        ctx: currentCtx,
      };
      for (const listener of listeners) {
        listener(snap);
      }
    },
  };
}
