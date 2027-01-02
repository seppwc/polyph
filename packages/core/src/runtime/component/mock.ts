import type { ReadEndpoint, WriteEndpoint } from "@polyph/query";
import type { ExampleMock } from "./component-definition";

type MockableEndpoint<TArgs, TData> =
  | ReadEndpoint<any, TArgs, TData>
  | WriteEndpoint<any, TArgs, TData>;

type MockResponse<TArgs, TData> =
  | TData
  | ((args: TArgs) => TData | Promise<TData>);

/** What `endpoint` returns in an example: a value, or a function of its args. */
function mockEndpoint<TArgs, TData>(
  endpoint: MockableEndpoint<TArgs, TData>,
  response: MockResponse<NoInfer<TArgs>, NoInfer<TData>>,
): ExampleMock {
  return { endpoint, value: response };
}

/**
 * Mocks for a component's `examples`.
 *
 * @example
 * mocks: [
 *   mock(listTodos, [{ id: "1", title: "Buy milk" }]),
 *   mock.error(deleteTodo, "Not allowed"),
 *   mock.pending(saveTodo),
 * ]
 */
export const mock = /* #__PURE__ */ Object.assign(mockEndpoint, {
  /** Makes the endpoint fail with this error. */
  error(
    endpoint: MockableEndpoint<any, any>,
    error: string | Error,
  ): ExampleMock {
    return {
      endpoint,
      value: () => {
        throw typeof error === "string" ? new Error(error) : error;
      },
    };
  },
  /** Makes the endpoint never finish, to show its loading state. */
  pending(endpoint: MockableEndpoint<any, any>): ExampleMock {
    return { endpoint, value: () => new Promise<never>(() => {}) };
  },
});
