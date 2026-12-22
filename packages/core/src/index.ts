export const version = "0.1.0";

export {
  machine,
  type InvokeConfig,
  type MachineDefinition,
  type MachineEnv,
  type MachineInstance,
  type MachineNav,
  type MachineOptions,
  type MachineSnapshot,
  type StateConfig,
  type TraceEvent,
  type TransitionConfig,
} from "@polyph/machine";

export {
  createQueryCache,
  createTanStackQueryCache,
  defineApi,
  getDefaultQueryCache,
  setDefaultQueryCache,
  type InvalidationTarget,
  type OptimisticConfig,
  type QueryCachePort,
  type QueryMatchHandlers,
  type QueryResult,
  type QueryStatus,
  type ReadEndpoint,
  type ReadEndpointConfig,
  type TanStackQueryCache,
  type TanStackQueryCacheOptions,
  type WriteEndpoint,
  type WriteEndpointConfig,
  type WriteRunOptions,
} from "@polyph/query";

export {
  adaptStandardSchema,
  formatIssues,
  isStandardSchema,
  SchemaError,
  t,
  type AdaptedStandardSchema,
  type AnyStandardSchema,
  type AnyTSchema,
  type SafeParseResult,
  type StandardSchemaV1,
  type SyncStandardSchemaProps,
  type TSchema,
} from "@polyph/schema";

export {
  component,
  type ComponentRuntimeRecord,
  type EmittedRecord,
  type InferInputProps,
  type InferOutputProps,
  type InferStores,
  type PolyphComponent,
  type PropsSchemaMap,
  type StatefulComponentDef,
  type StatelessComponentDef,
  type ViewContext,
} from "./runtime/component";

export {
  Scope,
  store,
  type ScopeProps,
  type StoreDefinition,
  type StoreInstance,
  type StoreOptions,
  type StoreStorageAdapter,
  type UsesMap,
} from "./runtime/store";

export { Each, type EachKey, type EachProps } from "./primitives/each";
export { Boundary, type BoundaryProps } from "./primitives/boundary";
export { Link, type LinkProps } from "./primitives/link";
export { Outlet, type OutletProps } from "./primitives/outlet";
export {
  Router,
  useRoute,
  useRouter,
  type RouterContextValue,
  type RouterProps,
} from "./primitives/router";
export {
  createBrowserHistory,
  createMemoryHistory,
  createRouter,
  isRouteRef,
  route,
  routes,
  type BuildRouteHelper,
  type MatchedRouteNode,
  type NavigateOptions,
  type RouteChildren,
  type RouteComponent,
  type RouteConfig,
  type RouteDefinition,
  type RouteGuard,
  type RouteGuardContext,
  type RouteGuardResult,
  type RouteHelperFn,
  type RouteMatch,
  type RouteRef,
  type RouterHistory,
  type RouterInstance,
  type RouterOptions,
  type RouterStoreCtx,
  type RouterStoreEvent,
  type RouterStoreInstance,
  type RouterStoreState,
  type RouteTable,
  type RouteTableInput,
} from "@polyph/router";
export {
  mount,
  type AppSnapshot,
  type AppTraceEvent,
  type ComponentSnapshot,
  type MountedApp,
  type MountOptions,
  type StoreSnapshot,
  type VerifyResult,
} from "./runtime/mount";
export { query } from "./runtime/query";
export { flush, flushSync } from "./runtime/scheduler";
export type { JSX } from "solid-js";
