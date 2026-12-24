import type * as CoreModule from "polyph";
import type { ExampleMocks, QueryCachePort, ReadEndpoint } from "polyph";
import { MockValidationError } from "../domain/mock-policy";
import type { MockedRuntimeHandle } from "../domain/ports";

export class MockedRuntimeFactory {
  create(mocks: ExampleMocks, coreMod: typeof CoreModule): MockedRuntimeHandle {
    const baseCache = coreMod.createQueryCache();
    const mockedReadEndpoints = new Map<
      ReadEndpoint<unknown, unknown, unknown>,
      ReadEndpoint<unknown, unknown, unknown>
    >();
    const restoreFns: Array<() => void> = [];
    const schemaErrors: MockValidationError[] = [];

    for (const [endpoint, mockEntry] of mocks.entries()) {
      const returnsAdapter = coreMod.adaptStandardSchema(endpoint.returns);
      if (typeof mockEntry !== "function" && !(mockEntry instanceof Error)) {
        const syncCheck = returnsAdapter.safeParse(mockEntry);
        if (!syncCheck.success) {
          schemaErrors.push(
            new MockValidationError(
              "SCHEMA_MISMATCH",
              `Mock for endpoint "${endpoint.id}" failed returns schema validation: ${syncCheck.issues.map((i) => i.message).join("; ")}`,
              { expected: "valid returns schema value", actual: mockEntry },
            ),
          );
        }
      }

      const executeMock = async (args: unknown): Promise<unknown> => {
        const raw =
          typeof mockEntry === "function"
            ? await (mockEntry as (a: unknown) => unknown)(args)
            : mockEntry;
        if (raw instanceof Error) {
          throw raw;
        }
        try {
          return await returnsAdapter.parseAsync(raw);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const mockErr = new MockValidationError(
            "SCHEMA_MISMATCH",
            `Mock for endpoint "${endpoint.id}" failed returns schema validation: ${msg}`,
            { expected: "valid returns schema value", actual: raw },
          );
          schemaErrors.push(mockErr);
          throw mockErr;
        }
      };

      if (endpoint.kind === "read") {
        const readEp = endpoint as ReadEndpoint<unknown, unknown, unknown>;
        const cloned: ReadEndpoint<unknown, unknown, unknown> = {
          ...readEp,
          run: (args: unknown) => executeMock(args),
        };
        mockedReadEndpoints.set(readEp, cloned);
      }

      const originalRun = endpoint.run;
      (
        endpoint as { run: (args?: unknown, options?: unknown) => Promise<unknown> }
      ).run = async (args?: unknown) => {
        if (!endpoint.args) {
          return executeMock(undefined);
        }
        const argsAdapter = coreMod.adaptStandardSchema(endpoint.args);
        const validatedArgs = await argsAdapter.parseAsync(args);
        return executeMock(validatedArgs);
      };
      restoreFns.push(() => {
        (endpoint as { run: typeof originalRun }).run = originalRun;
      });
    }

    const resolveEndpoint = <TArgsInput, TArgsOutput, TData>(
      ep: ReadEndpoint<TArgsInput, TArgsOutput, TData>,
    ): ReadEndpoint<TArgsInput, TArgsOutput, TData> =>
      (mockedReadEndpoints.get(
        ep as ReadEndpoint<unknown, unknown, unknown>,
      ) as ReadEndpoint<TArgsInput, TArgsOutput, TData> | undefined) ?? ep;

    const queryCache: QueryCachePort = {
      query: (ep, args) => baseCache.query(resolveEndpoint(ep), args),
      fetchQuery: (ep, args) => baseCache.fetchQuery(resolveEndpoint(ep), args),
      subscribe: (ep, args, listener) =>
        baseCache.subscribe(resolveEndpoint(ep), args, listener),
      invalidate: (ep, args) => baseCache.invalidate(resolveEndpoint(ep), args),
      getQueryData: (ep, args) =>
        baseCache.getQueryData(resolveEndpoint(ep), args),
      setQueryData: (ep, args, updater) =>
        baseCache.setQueryData(resolveEndpoint(ep), args, updater),
      cancelQueries: (ep, args) =>
        baseCache.cancelQueries(resolveEndpoint(ep), args),
      getCacheKey: (ep, args) => baseCache.getCacheKey(resolveEndpoint(ep), args),
      getSnapshot: () => baseCache.getSnapshot?.() ?? {},
      subscribeEvents: (listener) =>
        baseCache.subscribeEvents?.(listener) ?? (() => {}),
      emitEvent: (ev) => baseCache.emitEvent?.(ev),
      restoreEntry: (id, args, state) => baseCache.restoreEntry?.(id, args, state),
      clear: () => baseCache.clear(),
    };

    return {
      queryCache,
      getSchemaErrors() {
        return schemaErrors;
      },
      restore() {
        for (const fn of restoreFns) {
          fn();
        }
        baseCache.clear();
      },
    };
  }
}
