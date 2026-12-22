import {
  TraceLog,
  type MachineInstance,
  type MachineSnapshot,
  type TraceEvent,
} from "@polyph/machine";
import type { RouteMatch, RouteRef } from "../domain/types";

export type RouterStoreState = "ready" | "notFound";
export type RouterStoreEvent = "navigate";

export interface RouterStoreCtx {
  readonly name: string;
  readonly path: string;
  readonly pathname: string;
  readonly params: Record<string, unknown>;
  readonly search: Record<string, unknown>;
  readonly matched: ReadonlyArray<string>;
}

export interface RouterStoreInstance
  extends MachineInstance<RouterStoreCtx, RouterStoreState, RouterStoreEvent> {
  readonly name: "router";
}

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
  readonly current: RouteMatch;
  readonly stopped: boolean;
  commit(match: RouteMatch): void;
  subscribeMatch(listener: (match: RouteMatch) => void): () => void;
}

export function createRouterStore(
  options: RouterStoreOptions,
): InternalRouterStore {
  const listeners = new Set<
    (snapshot: MachineSnapshot<RouterStoreCtx, RouterStoreState>) => void
  >();
  const matchListeners = new Set<(match: RouteMatch) => void>();
  const traceLog = new TraceLog<RouterStoreCtx, RouterStoreState>({
    maxLength: options.maxTraceLength,
    clock: options.clock,
    onTrace: options.onTrace,
  });

  let currentMatch: RouteMatch = options.initialMatch;
  let currentState: RouterStoreState = toStoreState(options.initialMatch);
  let currentCtx: RouterStoreCtx = toStoreCtx(options.initialMatch);
  let destroyed = false;

  traceLog.recordInit(currentState, currentCtx);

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
      return traceLog.entries();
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
      matchListeners.clear();
    },
  };

  return {
    instance,
    get current() {
      return currentMatch;
    },
    get stopped() {
      return destroyed;
    },
    subscribeMatch(listener) {
      matchListeners.add(listener);
      return () => {
        matchListeners.delete(listener);
      };
    },
    commit(nextMatch: RouteMatch) {
      if (destroyed) return;
      const prevState = currentState;
      currentMatch = nextMatch;
      currentState = toStoreState(nextMatch);
      currentCtx = toStoreCtx(nextMatch);

      traceLog.recordTransition(
        prevState,
        currentState,
        "navigate",
        { name: nextMatch.name, path: nextMatch.path },
        currentCtx,
      );

      const snap: MachineSnapshot<RouterStoreCtx, RouterStoreState> = {
        state: currentState,
        ctx: currentCtx,
      };
      for (const listener of listeners) {
        listener(snap);
      }
      for (const listener of matchListeners) {
        listener(nextMatch);
      }
    },
  };
}
