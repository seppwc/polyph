import { ROUTE_REF_BRAND, type RouteRef } from "./types";

export interface RouteRefInit<
  Name extends string = string,
  Params extends Record<string, unknown> = Record<string, unknown>,
  Search extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly name: Name;
  readonly path: string;
  readonly pathname: string;
  readonly params: Params;
  readonly search: Search;
}

export function createRouteRef<
  Name extends string = string,
  Params extends Record<string, unknown> = Record<string, unknown>,
  Search extends Record<string, unknown> = Record<string, unknown>,
>(init: RouteRefInit<Name, Params, Search>): RouteRef<Name, Params, Search> {
  return Object.freeze({
    [ROUTE_REF_BRAND]: true as const,
    name: init.name,
    path: init.path,
    pathname: init.pathname,
    params: Object.freeze({ ...init.params }) as Params,
    search: Object.freeze({ ...init.search }) as Search,
  });
}

export function isRouteRef(value: unknown): value is RouteRef {
  return (
    typeof value === "object" &&
    value !== null &&
    ROUTE_REF_BRAND in value &&
    (value as Record<symbol, unknown>)[ROUTE_REF_BRAND] === true
  );
}

export function assertRouteRef(
  value: unknown,
  caller: string,
): asserts value is RouteRef {
  if (!isRouteRef(value)) {
    throw new Error(
      `POLYPH310: ${caller} requires a typed RouteRef from routes(). Raw URL strings are not allowed.`,
    );
  }
}
