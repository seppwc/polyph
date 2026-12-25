import packageJson from "../package.json";

export const version: string = packageJson.version;

export {
  machine,
  type AllEventsPayload,
  type EventPayloadSchema,
  type EventSendArgs,
  type EventsSchemaMap,
  type InferEventInput,
  type InferEventOutput,
  type InvokeBareEndpoint,
  type InvokeBoundEndpoint,
  type InvokeConfig,
  type InvokeEndpointRunner,
  type InvokeEndpointRunResult,
  type InvokeRunFn,
  type InvokeRunTarget,
  type MachineDefinition,
  type MachineEnv,
  type MachineInstance,
  type MachineNav,
  type MachineOptions,
  type MachineSnapshot,
  type NonNullInvokeArgs,
  type RedirectTarget,
  type StateConfig,
  type TraceEvent,
  type TransitionConfig,
} from "@polyph/machine";

export {
  createQueryCache,
  createTanStackQueryCache,
  getDefaultQueryCache,
  getRegisteredApiSchemas,
  setDefaultQueryCache,
  type ApiSchemaSummary,
  type BoundEndpoint,
  type BoundReadEndpoint,
  type BoundWriteEndpoint,
  type EndpointBindingSelector,
  type EndpointBindingSource,
  type InvalidationTarget,
  type ReadBindingOptions,
  type OptimisticConfig,
  type QueryCacheEvent,
  type QueryCacheEventType,
  type QueryCachePort,
  type QueryCacheRestoreState,
  type QueryCacheSnapshotEntry,
  type QueryMatchHandlers,
  type QueryResult,
  type QueryStatus,
  type ReadEndpoint,
  type ReadEndpointConfig,
  type ReadEndpointNoArgsConfig,
  type InvalidationPolicy,
  type TanStackQueryCache,
  type TanStackQueryCacheOptions,
  type WriteEndpoint,
  type WriteEndpointConfig,
  type WriteEndpointNoArgsConfig,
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
  type SchemaAst,
  type StandardSchemaV1,
  type SyncStandardSchemaProps,
  type TSchema,
} from "@polyph/schema";

export type {
  ComponentBindingsInfo,
  ComponentRuntimeRecord,
  EmittedRecord,
} from "./runtime/registry/registry";

export {
  type InferInputProps,
  type InferOutputProps,
  type PropsSchemaMap,
} from "./runtime/component/component-props";

export { component } from "./runtime/component/component";
export { mock } from "./runtime/component/mock";
export type { ConnectTools } from "./runtime/component/connection";
export type {
  ErrorProps,
  FieldProps,
  FormConfig,
  FormSnapshot,
  FormView,
} from "./runtime/component/form";
export type {
  TaskConfig,
  TaskSnapshot,
  TaskStatus,
} from "./runtime/component/tasks";

export {
  type A11yExpectation,
  type ComponentContract,
  type ComponentExample,
  type EmittedExpectation,
  type ExampleEndpoint,
  type ExampleExpect,
  type ExampleMock,
  type ExampleMocks,
  type ExampleMockValue,
  type ExampleSendStep,
  type ExampleStep,
  type InferStores,
  type InferViewQueries,
  type PolyphComponent,
  type QueriesMap,
  type QueryEntry,
  type StatefulComponentDef,
  type StatelessComponentDef,
  type ViewContext,
} from "./runtime/component/component-definition";

export {
  store,
  type AnyStoreInstance,
  type StoreDefinition,
  type StoreInstance,
  type StoreOptions,
  type StoresMap,
} from "./runtime/store/store";

export { type StoreStorageAdapter } from "./runtime/store/store-persistence";

export { Scope, type ScopeProps } from "./primitives/control/scope";
export { Each, type EachKey, type EachProps } from "./primitives/control/each";
export {
  Boundary,
  type BoundaryProps,
} from "./primitives/control/boundary";
export {
  lazy,
  type LazyComponent,
  type LazyOptions,
} from "./primitives/router/lazy";
export { Link, type LinkProps } from "./primitives/router/link";
export { Outlet, type OutletProps } from "./primitives/router/outlet";
export { Router, type RouterProps } from "./primitives/router/router";
export {
  useRoute,
  useRouter,
  type RouterContextValue,
} from "./primitives/router/router-context";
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
  type NavTraceEvent,
  type RouteChildren,
  type RouteComponent,
  type RouteConfig,
  type RouteDefinition,
  type RouteGuard,
  type RouteGuardContext,
  type RouteGuardRedirect,
  type RouteGuardResult,
  type RouteHelperFn,
  type RouteIntrospectionEntry,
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
  type A11yNode,
  type AppIntrospection,
  type AppSnapshot,
  type AppTraceEvent,
  type BindingsIntrospection,
  type ComponentSnapshot,
  type ComponentTreeNode,
  type DomWriteTraceEvent,
  type MountedApp,
  type MountOptions,
  type StoreSnapshot,
  type VerifyResult,
} from "./runtime/mount/mount";
export {
  listAccessibleElements,
  type AccessibleElement,
} from "./runtime/mount/a11y";
export { query, type ViewQueryResult } from "./runtime/mount/query";
export { flush, flushSync } from "./runtime/mount/scheduler";
export type { JSX } from "solid-js";
