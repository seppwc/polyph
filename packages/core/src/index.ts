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
  type PolyphComponent,
  type PropsSchemaMap,
  type StatefulComponentDef,
  type StatelessComponentDef,
  type ViewContext,
} from "./runtime/component";

export { Each, type EachKey, type EachProps } from "./primitives/each";
export { Boundary, type BoundaryProps } from "./primitives/boundary";
export {
  mount,
  type AppSnapshot,
  type ComponentSnapshot,
  type MountedApp,
  type MountOptions,
  type VerifyResult,
} from "./runtime/mount";
export { query } from "./runtime/query";
export { flush, flushSync } from "./runtime/scheduler";
export type { JSX } from "solid-js";
