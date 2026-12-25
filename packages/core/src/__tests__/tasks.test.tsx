import { afterEach, describe, expect, it } from "vitest";
import {
  component,
  createQueryCache,
  mount,
  query,
  t,
  type MountedApp,
} from "../index";

describe("tasks", () => {
  let app: MountedApp | undefined;

  afterEach(() => {
    app?.unmount();
    app = undefined;
  });

  it("runs one request per key and reports each separately", async () => {
    const { requests, mountRows } = createRows();
    app = mountRows();

    app.send("remove", "a");
    app.send("remove", "b");
    await settle();
    const whilePending = rowTexts();
    requests.get("a")!.resolve();
    requests.get("b")!.reject(new Error("Not allowed"));
    await settle();

    expect(whilePending).toEqual(["a pending", "b pending", "c"]);
    expect(rowTexts()).toEqual(["a", "b Not allowed", "c"]);
  });

  it("ignores a repeated event while its key is pending", () => {
    const { mountRows } = createRows();
    app = mountRows();

    const results = [app.send("remove", "a"), app.send("remove", "a")];

    expect(results).toEqual([true, false]);
  });

  it("clears the error when the task runs again", async () => {
    const { requests, mountRows } = createRows();
    app = mountRows();
    app.send("remove", "a");
    await settle();
    requests.get("a")!.reject(new Error("Offline"));
    await settle();

    app.send("remove", "a");

    expect(app.snapshot().components[0]!.tasks).toEqual({
      remove: { pending: ["a"], errors: {} },
    });
  });

  it("leaves the machine state alone", () => {
    const { mountRows } = createRows();
    app = mountRows();

    app.send("remove", "a");
    app.send("rename");

    expect(app.snapshot().state).toBe("renaming");
  });

  it("rejects payloads that do not match the event", () => {
    const { mountRows } = createRows();
    app = mountRows();

    expect(() => app!.send("remove", 1)).toThrow("Expected string");
  });

  it("types tasks by their event", () => {
    const save = query.write({ args: t.string(), returns: t.string(), run: async (id) => id });
    const Untyped = component("Untyped", {
      initial: "idle",
      events: { save: t.string() },
      states: { idle: {} },
      tasks: {
        // @ts-expect-error "sav" is not an event
        sav: { run: save.from(({ event }) => event) },
      },
      view: () => <p />,
    });

    expect(() => mount(() => <Untyped />)).toThrow('Task "sav" has no event');
  });

  function createRows() {
    const requests = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();
    const removeRow = query.write({
      args: t.object({ id: t.string() }),
      returns: t.boolean(),
      run: ({ id }) =>
        new Promise<boolean>((resolve, reject) => {
          requests.set(id, { resolve: () => resolve(true), reject });
        }),
    });
    const Rows = component("Rows", {
      initial: "idle",
      events: { remove: t.string(), rename: null },
      states: { idle: { on: { rename: { to: "renaming" } } }, renaming: {} },
      tasks: {
        remove: {
          run: removeRow.from(({ event }) => ({ id: event })),
          key: (id) => id,
        },
      },
      view: ({ tasks }) => (
        <ul>
          {["a", "b", "c"].map((id) => (
            <li>
              {[id, tasks.remove.pending(id) ? "pending" : "", tasks.remove.error(id)?.message ?? ""]
                .filter(Boolean)
                .join(" ")}
            </li>
          ))}
        </ul>
      ),
    });
    return {
      requests,
      mountRows: () => mount(() => <Rows />, { queryCache: createQueryCache() }),
    };
  }

  function rowTexts(): Array<string | null> {
    return Array.from(app!.container.querySelectorAll("li"), (row) => row.textContent);
  }

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await app!.flush();
  }
});
