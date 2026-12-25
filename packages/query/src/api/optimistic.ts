import type {
  InvalidationTarget,
  OptimisticConfig,
  QueryCachePort,
  ReadEndpoint,
} from "../domain/ports";

interface OptimisticLayer {
  readonly apply: (data: unknown) => unknown;
  settled: boolean;
}

/**
 * The optimistic updates in flight for one cached query. Rolling one back
 * replays the others over the original data, so overlapping writes do not
 * undo each other.
 */
class OptimisticLayers {
  private readonly layers: OptimisticLayer[] = [];
  private baseData: unknown;
  private lastWritten: unknown;

  constructor(
    private readonly cache: QueryCachePort,
    private readonly endpoint: ReadEndpoint<any, any, any>,
    private readonly args: unknown,
    private readonly onEmpty: () => void,
  ) {}

  push(apply: (data: any) => unknown): OptimisticLayer | undefined {
    const currentData = this.read();
    if (currentData === undefined) return undefined;
    if (this.layers.length === 0 || this.wasReplaced()) {
      this.layers.length = 0;
      this.baseData = currentData;
    }
    const nextData = apply(currentData);
    const layer: OptimisticLayer = { apply, settled: false };
    this.layers.push(layer);
    this.write("query:optimistic:apply", nextData);
    return layer;
  }

  commit(layer: OptimisticLayer): void {
    layer.settled = true;
    this.releaseIfSettled();
  }

  rollback(layer: OptimisticLayer): void {
    const index = this.layers.indexOf(layer);
    if (index === -1 || this.wasReplaced()) {
      // Someone else replaced the data, so it can no longer be unwound here.
      this.commit(layer);
      void this.cache.invalidate(this.endpoint, this.args);
      return;
    }
    this.layers.splice(index, 1);
    const restoredData = this.layers.reduce(
      (data, { apply }) => apply(data),
      this.baseData,
    );
    this.write("query:optimistic:rollback", restoredData);
    this.releaseIfSettled();
  }

  private releaseIfSettled(): void {
    if (this.layers.every(({ settled }) => settled)) {
      this.layers.length = 0;
      this.onEmpty();
    }
  }

  private wasReplaced(): boolean {
    return this.read() !== this.lastWritten;
  }

  private read(): unknown {
    return this.cache.getQueryData(this.endpoint, this.args);
  }

  private write(
    type: "query:optimistic:apply" | "query:optimistic:rollback",
    data: unknown,
  ): void {
    this.cache.emitEvent?.({
      type,
      endpoint: this.endpoint.id,
      key: this.cache.getCacheKey(this.endpoint, this.args),
      args: this.args,
      data,
      timestamp: Date.now(),
    });
    this.cache.setQueryData(this.endpoint, this.args, data);
    this.lastWritten = this.read();
  }
}

const layersByCache = new WeakMap<
  QueryCachePort,
  Map<string, OptimisticLayers>
>();

function getOptimisticLayers(
  cache: QueryCachePort,
  endpoint: ReadEndpoint<any, any, any>,
  args: unknown,
): OptimisticLayers {
  let layersByKey = layersByCache.get(cache);
  if (!layersByKey) {
    layersByKey = new Map();
    layersByCache.set(cache, layersByKey);
  }
  const key = cache.getCacheKey(endpoint, args);
  const existing = layersByKey.get(key);
  if (existing) return existing;

  const entries = layersByKey;
  const created = new OptimisticLayers(cache, endpoint, args, () => {
    if (entries.get(key) === created) entries.delete(key);
  });
  entries.set(key, created);
  return created;
}

export class OptimisticTransaction<WriteArgs> {
  private applied:
    | { readonly layers: OptimisticLayers; readonly layer: OptimisticLayer }
    | undefined;

  async begin<QueryArgsInput, QueryArgsOutput, QueryData>(
    cache: QueryCachePort,
    opt: OptimisticConfig<WriteArgs, QueryArgsInput, QueryArgsOutput, QueryData>,
    validatedArgs: WriteArgs,
  ): Promise<void> {
    const targetArgs =
      typeof opt.args === "function"
        ? (opt.args as (writeArgs: WriteArgs) => QueryArgsInput)(validatedArgs)
        : opt.args;

    await cache.cancelQueries(opt.query, targetArgs);
    if (cache.getQueryData(opt.query, targetArgs) === undefined) return;

    const layers = getOptimisticLayers(cache, opt.query, targetArgs);
    const layer = layers.push((data: QueryData) =>
      opt.apply(data, validatedArgs),
    );
    this.applied = layer && { layers, layer };
  }

  commit(): void {
    this.applied?.layers.commit(this.applied.layer);
  }

  rollback(): void {
    this.applied?.layers.rollback(this.applied.layer);
  }
}

export async function invalidateTargets<WriteArgs>(
  cache: QueryCachePort,
  invalidates: ReadonlyArray<InvalidationTarget<WriteArgs>>,
  validatedArgs: WriteArgs,
): Promise<void> {
  await Promise.all(
    invalidates.map((target) => {
      if ("kind" in target) {
        return cache.invalidate(target);
      }
      const targetArgs =
        typeof target.args === "function"
          ? target.args(validatedArgs)
          : target.args;
      return cache.invalidate(target.query, targetArgs);
    }),
  );
}
