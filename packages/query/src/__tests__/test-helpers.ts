import { t, type StandardSchemaV1 } from "@polyph/schema";
import { defineApi } from "../index";

export const TodoSchema = t.object({
  id: t.string(),
  title: t.string(),
  done: t.boolean(),
});

export type Todo = t.infer<typeof TodoSchema>;

export function makeCreateTodo() {
  return defineApi.write({
    args: t.object({ title: t.string() }),
    returns: TodoSchema,
    run: async ({ title }) => ({ id: "1", title, done: false }),
  });
}

export function makeNonEmptyStringSchema(): StandardSchemaV1<string, string> {
  return {
    "~standard": {
      version: 1,
      vendor: "custom-test",
      validate(value) {
        if (typeof value === "string" && value.length > 0) {
          return { value };
        }
        return { issues: [{ message: "Non-empty string required" }] };
      },
    },
  };
}

export function flushPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
