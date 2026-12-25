import type * as CoreModule from "polyph";
import type {
  QueryCachePort,
  ReadEndpoint,
  WriteRunOptions,
} from "polyph";
import { MockValidationError, type ResolvedMocks } from "../domain/mock-policy";
import type {
  MockedRuntimeHandle,
  MockRuntimeFactoryPort,
} from "../domain/ports";

interface MockResponse {
  readonly raw: unknown;
  readonly parsed: unknown;
}

export class MockedRuntimeFactory implements MockRuntimeFactoryPort {
  create(mocks: ResolvedMocks, coreMod: typeof CoreModule): MockedRuntimeHandle {
    const baseCache = coreMod.createQueryCache();
    const mockedReadEndpoints = new Map<
      ReadEndpoint<unknown, unknown, unknown>,
      ReadEndpoint<unknown, unknown, unknown>
    >();
    const restoreFns: Array<() => void> = [];
    const schemaErrors: MockValidationError[] = [];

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

      const resolveMock = async (args: unknown): Promise<MockResponse> => {
        const raw =
          typeof mockEntry === "function"
            ? await (mockEntry as (a: unknown) => unknown)(args)
            : mockEntry;
        if (raw instanceof Error) {
          throw raw;
        }
        try {
          return { raw, parsed: await returnsAdapter.parseAsync(raw) };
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

      if (endpoint.kind === "write") {
        const { run, runWith } = endpoint;
        endpoint.run = (args?: unknown, options?: WriteRunOptions) =>
          runWith(async (parsedArgs) => (await resolveMock(parsedArgs)).raw, args, {
            cache: options?.cache ?? queryCache,
          });
        restoreFns.push(() => {
          endpoint.run = run;
        });
        continue;
      }

      const { run, runParsed } = endpoint;
      const runMockParsed = async (args: unknown): Promise<unknown> =>
        (await resolveMock(args)).parsed;
      const runMock = async (args?: unknown): Promise<unknown> =>
        runMockParsed(
          endpoint.args
            ? await coreMod.adaptStandardSchema(endpoint.args).parseAsync(args)
            : undefined,
        );
      const mockedEndpoint: ReadEndpoint = {
        ...endpoint,
        run: runMock,
        runParsed: runMockParsed,
      };
      mockedReadEndpoints.set(endpoint, mockedEndpoint);
      endpoint.run = runMock;
      endpoint.runParsed = runMockParsed;
      restoreFns.push(() => {
        endpoint.run = run;
        endpoint.runParsed = runParsed;
      });
    }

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
