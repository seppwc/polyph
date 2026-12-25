import type { AnyStandardSchema, StandardSchemaV1 } from "@polyph/schema";
import type { RoutePattern } from "./route-pattern";

export const ROUTE_REF_BRAND: unique symbol = Symbol.for("polyph.routeRef");
export const ROUTE_DEF_BRAND: unique symbol = Symbol.for("polyph.routeDef");
export const ROUTE_TABLE_META: unique symbol = Symbol.for("polyph.routeTableMeta");

export type RouteComponent = any;

export interface RouteRef<
  Name extends string = string,
  Params extends Record<string, unknown> = Record<string, unknown>,
  Search extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly [ROUTE_REF_BRAND]: true;
  readonly name: Name;
  readonly path: string;
  readonly pathname: string;
  readonly params: Params;
  readonly search: Search;
}

export type RouteGuardRedirect = (
  routeName: string,
  input?: Record<string, unknown>,
) => RouteRef<any, any, any>;

export interface RouteGuardContext<
  Params extends Record<string, unknown> = Record<string, unknown>,
  Search extends Record<string, unknown> = Record<string, unknown>,
  Stores extends Record<string, any> = Record<string, any>,
> {
  readonly params: Params;
  readonly search: Search;
  readonly stores: Stores;
  readonly to: RouteRef<string, Params, Search>;
  readonly redirect: RouteGuardRedirect;
}

export type RouteGuardResult = boolean | RouteRef<any, any, any>;

export type RouteGuard<
  Params extends Record<string, unknown> = Record<string, unknown>,
  Search extends Record<string, unknown> = Record<string, unknown>,
  Stores extends Record<string, any> = Record<string, any>,
> = (ctx: RouteGuardContext<Params, Search, Stores>) => RouteGuardResult;

export type RouteChildren = Record<string, RouteDefinition<any, any, any, any, any>>;

export interface RouteConfig<
  TComponent = RouteComponent,
  TParams extends AnyStandardSchema | undefined = undefined,
  TSearch extends AnyStandardSchema | undefined = undefined,
  TChildren extends RouteChildren | undefined = undefined,
  TStores extends Record<string, any> = Record<string, any>,
> {
  readonly component: TComponent;
  readonly params?: TParams;
  readonly search?: TSearch;
  readonly guard?: RouteGuard<
    InferSchemaOutput<TParams>,
    InferSchemaOutput<TSearch>,
    TStores
  >;
  /**
   * Page title, applied to the document by `<Router>`. The deepest matched
   * route that has one wins.
   */
  readonly title?:
    | string
    | ((input: {
        readonly params: InferSchemaOutput<TParams>;
        readonly search: InferSchemaOutput<TSearch>;
      }) => string);
  readonly children?: TChildren;
}

export interface RouteDefinition<
  TComponent = RouteComponent,
  TParams extends AnyStandardSchema | undefined = undefined,
  TSearch extends AnyStandardSchema | undefined = undefined,
  TChildren extends RouteChildren | undefined = undefined,
  TStores extends Record<string, any> = Record<string, any>,
> {
  readonly [ROUTE_DEF_BRAND]: true;
  readonly path: string;
  readonly config: RouteConfig<
    TComponent,
    TParams,
    TSearch,
    TChildren,
    TStores
  >;
}

export type InferSchemaInput<S> = S extends StandardSchemaV1
  ? StandardSchemaV1.InferInput<S> extends Record<string, unknown>
    ? StandardSchemaV1.InferInput<S>
    : Record<string, unknown>
  : Record<string, never>;

export type InferSchemaOutput<S> = S extends StandardSchemaV1
  ? StandardSchemaV1.InferOutput<S> extends Record<string, unknown>
    ? StandardSchemaV1.InferOutput<S>
    : Record<string, unknown>
  : Record<string, never>;

type HasRequiredKeys<T> = Record<string, never> extends T ? false : true;

type CombineParams<A, B> = A extends Record<string, never>
  ? B
  : B extends Record<string, never>
    ? A
    : A & B;

type RouteHelperArg<ParamsInput, SearchInput> =
  HasRequiredKeys<ParamsInput> extends true
    ? HasRequiredKeys<SearchInput> extends true
      ? [input: ParamsInput & { readonly search: SearchInput }]
      : [input: ParamsInput & { readonly search?: SearchInput }]
    : HasRequiredKeys<SearchInput> extends true
      ? [input: { readonly search: SearchInput }]
      : [input?: { readonly search?: SearchInput }];

export type RouteHelperFn<
  Name extends string,
  ParamsInput extends Record<string, unknown>,
  ParamsOutput extends Record<string, unknown>,
  SearchInput extends Record<string, unknown>,
  SearchOutput extends Record<string, unknown>,
> = (...args: RouteHelperArg<ParamsInput, SearchInput>) => RouteRef<
  Name,
  ParamsOutput,
  SearchOutput
>;

export type BuildRouteHelper<
  Name extends string,
  Def,
  ParentParamsInput extends Record<string, unknown> = Record<string, never>,
  ParentParamsOutput extends Record<string, unknown> = Record<string, never>,
> = Def extends RouteDefinition<
  any,
  infer TParams,
  infer TSearch,
  infer TChildren,
  any
>
  ? RouteHelperFn<
      Name,
      CombineParams<ParentParamsInput, InferSchemaInput<TParams>>,
      CombineParams<ParentParamsOutput, InferSchemaOutput<TParams>>,
      InferSchemaInput<TSearch>,
      InferSchemaOutput<TSearch>
    > &
      (TChildren extends RouteChildren
        ? {
            readonly [K in keyof TChildren & string]: BuildRouteHelper<
              `${Name}.${K}`,
              TChildren[K],
              CombineParams<ParentParamsInput, InferSchemaInput<TParams>>,
              CombineParams<ParentParamsOutput, InferSchemaOutput<TParams>>
            >;
          }
        : unknown)
  : never;

export type RouteTableInput = Record<string, RouteDefinition<any, any, any, any, any>> & {
  readonly notFound: RouteDefinition<any, any, any, any, any>;
};

export interface CompiledRouteNode {
  readonly name: string;
  readonly fullPattern: string;
  readonly routePattern: RoutePattern;
  readonly definition: RouteDefinition<any, any, any, any, any>;
  readonly parent: CompiledRouteNode | null;
  readonly children: ReadonlyArray<CompiledRouteNode>;
  readonly paramSchemas: ReadonlyArray<AnyStandardSchema>;
  readonly searchSchema?: AnyStandardSchema;
}

export interface RouteTableMetadata {
  readonly nodes: ReadonlyArray<CompiledRouteNode>;
  readonly notFound: CompiledRouteNode;
  readonly byName: ReadonlyMap<string, CompiledRouteNode>;
}

export type RouteTable<T extends RouteTableInput> = {
  readonly [K in keyof T & string]: BuildRouteHelper<K, T[K]>;
} & {
  readonly [ROUTE_TABLE_META]: RouteTableMetadata;
};

export interface MatchedRouteNode {
  readonly name: string;
  readonly pattern: string;
  readonly component: RouteComponent;
  readonly params: Record<string, unknown>;
  readonly search: Record<string, unknown>;
  readonly guard?: RouteGuard<any, any, any>;
}

export interface RouteMatch {
  readonly name: string;
  readonly path: string;
  readonly pathname: string;
  readonly params: Record<string, unknown>;
  readonly search: Record<string, unknown>;
  readonly isNotFound: boolean;
  /** Title of the deepest matched route that has one. */
  readonly title?: string;
  readonly matched: ReadonlyArray<MatchedRouteNode>;
}
