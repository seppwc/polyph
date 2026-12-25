import {
  getRegisteredApiSchemas,
  type ApiSchemaSummary,
  type QueryCacheSnapshotEntry,
} from "@polyph/query";
import type { RouteIntrospectionEntry, RouterStoreCtx } from "@polyph/router";
import type { ComponentBindingsInfo, EmittedRecord } from "../registry/registry";
import type { A11yNode } from "./a11y";
import { toSerializable } from "./serializable";
import {
  buildSnapshot,
  type MountedSources,
  type StoreSnapshot,
} from "./snapshot-builder";

export interface ComponentTreeNode {
  readonly id: string;
  readonly component: string;
  readonly state: string | null;
  readonly ctx: Record<string, unknown>;
  readonly emitted: ReadonlyArray<EmittedRecord>;
  readonly bindings: ComponentBindingsInfo;
  readonly children: ReadonlyArray<ComponentTreeNode>;
}

export interface BindingsIntrospection {
  readonly components: ReadonlyArray<{
    readonly id: string;
    readonly component: string;
    readonly parentId: string | null;
    readonly state: string | null;
    readonly stores: Readonly<
      Record<string, { readonly store: string; readonly state: string }>
    >;
    readonly props: ReadonlyArray<string>;
    readonly states: ReadonlyArray<string>;
  }>;
  readonly queries: ReadonlyArray<{
    readonly key: string;
    readonly endpoint: string;
    readonly status: "loading" | "error" | "ready";
  }>;
}

export interface AppIntrospection {
  readonly component: string | null;
  readonly state: string | null;
  readonly ctx: Record<string, unknown>;
  readonly a11y: ReadonlyArray<A11yNode>;
  readonly query: Record<string, QueryCacheSnapshotEntry>;
  readonly componentTree: ReadonlyArray<ComponentTreeNode>;
  readonly bindings: BindingsIntrospection;
  readonly stores: Record<string, StoreSnapshot>;
  readonly route: RouterStoreCtx | null;
  readonly routes: ReadonlyArray<RouteIntrospectionEntry>;
  readonly api: ReadonlyArray<ApiSchemaSummary>;
}

export function buildIntrospection(
  sources: MountedSources,
): AppIntrospection {
  const { registryState } = sources;
  const snap = buildSnapshot(sources);
  const activeRouter = registryState.getActiveRouter();
  const nodeById = new Map<
    string,
    ComponentTreeNode & { readonly children: ComponentTreeNode[] }
  >();
  const roots: ComponentTreeNode[] = [];
  const componentBindings: Array<BindingsIntrospection["components"][number]> =
    [];

  let fallbackIdx = 0;
  for (const comp of registryState.components) {
    fallbackIdx += 1;
    const id = comp.id ?? `${comp.name}#${fallbackIdx}`;
    const parentId = comp.parentId ?? null;
    const compSnap = toSerializable(comp.snapshot());
    const bindings: ComponentBindingsInfo = toSerializable(
      comp.bindings?.() ?? { stores: {}, props: [], states: [] },
    );

    componentBindings.push({
      id,
      component: compSnap.component,
      parentId,
      state: compSnap.state,
      stores: bindings.stores,
      props: bindings.props,
      states: bindings.states,
    });

    const node: ComponentTreeNode & { readonly children: ComponentTreeNode[] } =
      {
        id,
        component: compSnap.component,
        state: compSnap.state,
        ctx: compSnap.ctx,
        emitted: compSnap.emitted,
        bindings,
        children: [],
      };
    nodeById.set(id, node);
  }

  fallbackIdx = 0;
  for (const comp of registryState.components) {
    fallbackIdx += 1;
    const id = comp.id ?? `${comp.name}#${fallbackIdx}`;
    const parentId = comp.parentId ?? null;
    const node = nodeById.get(id)!;
    if (parentId && nodeById.has(parentId)) {
      nodeById.get(parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const queryBindings = Object.values(snap.query).map((q) => ({
    key: q.key,
    endpoint: q.endpoint,
    status: q.status,
  }));

  return {
    component: snap.component,
    state: snap.state,
    ctx: snap.ctx,
    a11y: snap.a11y,
    query: snap.query,
    componentTree: roots,
    bindings: {
      components: componentBindings,
      queries: queryBindings,
    },
    stores: snap.stores,
    route: snap.route,
    routes: toSerializable(activeRouter?.getRouteTable?.() ?? []),
    api: toSerializable(getRegisteredApiSchemas()),
  };
}
