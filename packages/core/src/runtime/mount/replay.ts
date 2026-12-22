import type { QueryCachePort } from "@polyph/query";
import type { RouterInstance } from "@polyph/router";
import type { ComponentRuntimeRecord } from "../registry/registry";
import type { StoreInstance } from "../store/store";
import { flushSync } from "./scheduler";

export interface ReplayContext {
  readonly components: ReadonlySet<ComponentRuntimeRecord>;
  readonly stores: ReadonlyMap<StoreInstance<any, any, any>, number>;
  readonly router?: RouterInstance;
  readonly queryCache?: QueryCachePort;
}

export class TraceReplayer {
  replay(
    context: ReplayContext | ReadonlySet<ComponentRuntimeRecord>,
    events: ReadonlyArray<any>,
  ): void {
    const ctx: ReplayContext =
      context instanceof Set
        ? { components: context, stores: new Map() }
        : (context as ReplayContext);

    const componentList = Array.from(ctx.components);
    const storeByName = new Map<string, StoreInstance<any, any, any>>();
    for (const storeInst of ctx.stores.keys()) {
      storeByName.set(storeInst.name, storeInst);
    }

    for (const ev of events) {
      if (!ev || typeof ev !== "object") continue;

      if (ev.type === "transition") {
        if (
          typeof ev.event !== "string" ||
          ev.event === "invoke.done" ||
          ev.event === "invoke.error" ||
          ev.event.startsWith("after:")
        ) {
          continue;
        }

        if (typeof ev.store === "string") {
          if (ev.store === "router") {
            if (
              ev.event === "navigate" &&
              ev.payload &&
              typeof ev.payload === "object" &&
              "path" in ev.payload
            ) {
              ctx.router?.replayPath?.(String((ev.payload as { path: unknown }).path));
            }
            continue;
          }

          if (ev.event.includes(".")) {
            continue;
          }

          const targetStore = storeByName.get(ev.store);
          targetStore?.send(ev.event, ev.payload);
          continue;
        }

        let targetComp: ComponentRuntimeRecord | undefined;
        if (typeof ev.component === "string") {
          const matches = componentList.filter((c) => c.name === ev.component);
          const idx =
            typeof ev.componentIndex === "number" ? ev.componentIndex : 0;
          targetComp = matches[idx] ?? matches[0];
        } else {
          targetComp = componentList[0];
        }

        targetComp?.send(ev.event, ev.payload);
        continue;
      }

      if (
        ev.type === "query:ready" ||
        ev.type === "query:set" ||
        ev.type === "query:optimistic:apply" ||
        ev.type === "query:optimistic:rollback"
      ) {
        if (typeof ev.endpoint === "string") {
          ctx.queryCache?.restoreEntry?.(ev.endpoint, ev.args, {
            status: "ready",
            data: ev.data,
          });
        }
        continue;
      }

      if (ev.type === "query:error") {
        if (typeof ev.endpoint === "string") {
          ctx.queryCache?.restoreEntry?.(ev.endpoint, ev.args, {
            status: "error",
            error: typeof ev.error === "string" ? ev.error : "Query error",
          });
        }
      }
    }

    flushSync();
  }
}
