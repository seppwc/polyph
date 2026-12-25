import type { AnyStandardSchema } from "@polyph/schema";
import {
  ROUTE_DEF_BRAND,
  type RouteChildren,
  type RouteConfig,
  type RouteDefinition,
} from "./types";

export function route<
  TComponent = any,
  TParams extends AnyStandardSchema | undefined = undefined,
  TSearch extends AnyStandardSchema | undefined = undefined,
  TChildren extends RouteChildren | undefined = undefined,
  TStores extends Record<string, any> = Record<string, any>,
>(
  path: string,
  config: RouteConfig<TComponent, TParams, TSearch, TChildren, TStores>,
): NoInfer<
  RouteDefinition<TComponent, TParams, TSearch, TChildren, TStores>
> {
  if (!path || typeof path !== "string") {
    throw new Error("route(path, config) requires a non-empty path string.");
  }
  return {
    [ROUTE_DEF_BRAND]: true,
    path,
    config,
  };
}
