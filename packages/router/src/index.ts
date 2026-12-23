export { route } from "./domain/route-definition";
export { createNotFoundMatch, matchRouteUrl } from "./domain/route-matcher";
export { assertRouteRef, isRouteRef } from "./domain/route-ref";
export { getRouteTableMetadata, routes } from "./domain/route-table";
export {
  ROUTE_DEF_BRAND,
  ROUTE_REF_BRAND,
  ROUTE_TABLE_META,
  type BuildRouteHelper,
  type CompiledRouteNode,
  type InferSchemaInput,
  type InferSchemaOutput,
  type MatchedRouteNode,
  type RouteChildren,
  type RouteComponent,
  type RouteConfig,
  type RouteDefinition,
  type RouteGuard,
  type RouteGuardContext,
  type RouteGuardRedirect,
  type RouteGuardResult,
  type RouteHelperFn,
  type RouteMatch,
  type RouteRef,
  type RouteTable,
  type RouteTableInput,
  type RouteTableMetadata,
} from "./domain/types";
export { joinRoutePaths, parseUrlParts } from "./domain/url";
export { createBrowserHistory } from "./history/browser-history";
export { type RouterHistory } from "./history/history";
export { createMemoryHistory } from "./history/memory-history";
export {
  MAX_GUARD_REDIRECTS,
  resolveNavigation,
  type NavigationResolution,
} from "./navigation/resolve-navigation";
export {
  createRouter,
  type NavigateOptions,
  type NavTraceEvent,
  type RouteIntrospectionEntry,
  type RouterInstance,
  type RouterOptions,
} from "./router";
export {
  type RouterStoreCtx,
  type RouterStoreEvent,
  type RouterStoreInstance,
  type RouterStoreState,
} from "./store/router-store";
