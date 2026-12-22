import type {
  InvalidationTarget,
  OptimisticConfig,
  QueryCachePort,
} from "../domain/ports";

export class OptimisticTransaction<WriteArgs> {
  private rollbackFn: (() => void) | undefined;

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
    const previousData = cache.getQueryData(opt.query, targetArgs);

    if (previousData !== undefined) {
      const nextData = opt.apply(previousData, validatedArgs);
      const key = cache.getCacheKey(opt.query, targetArgs);
      cache.emitEvent?.({
        type: "query:optimistic:apply",
        endpoint: opt.query.id,
        key,
        args: targetArgs,
        data: nextData,
        timestamp: Date.now(),
      });
      cache.setQueryData(opt.query, targetArgs, nextData);
      this.rollbackFn = () => {
        cache.emitEvent?.({
          type: "query:optimistic:rollback",
          endpoint: opt.query.id,
          key,
          args: targetArgs,
          data: previousData,
          timestamp: Date.now(),
        });
        cache.setQueryData(opt.query, targetArgs, previousData);
      };
    }
  }

  rollback(): void {
    this.rollbackFn?.();
  }
}

export async function invalidateTargets<WriteArgs>(
  cache: QueryCachePort,
  invalidates: ReadonlyArray<InvalidationTarget<WriteArgs>>,
  validatedArgs: WriteArgs,
): Promise<void> {
  for (const target of invalidates) {
    if ("kind" in target) {
      await cache.invalidate(target);
    } else {
      const targetArgs =
        typeof target.args === "function"
          ? target.args(validatedArgs)
          : target.args;
      await cache.invalidate(target.query, targetArgs);
    }
  }
}
