import { afterEach, describe, expect, it } from "vitest";
import {
  component,
  createQueryCache,
  mount,
  query,
  t,
  type MountedApp,
} from "../index";

describe("queries with keepPrevious", () => {
  let app: MountedApp | undefined;

  afterEach(() => {
    app?.unmount();
    app = undefined;
  });

  it.each([
    [true, ["page 1", "page 1 (previous)", "page 2"]],
    [false, ["page 1", "Loading", "page 2"]],
  ])("keepPrevious: %s shows %j", async (keepPrevious, expected) => {
    app = mountPages({ keepPrevious });
    await settle();
    const texts = [app.container.textContent];

    app.send("next");
    await app.flush();
    texts.push(app.container.textContent);
    await settle();
    texts.push(app.container.textContent);

    expect(texts).toEqual(expected);
  });

  it("shows the error when the new page fails", async () => {
    app = mountPages({ keepPrevious: true, failingPage: 2 });
    await settle();

    app.send("next");
    await settle();

    expect(app.container.textContent).toBe("No page 2");
  });

  function mountPages({
    keepPrevious,
    failingPage,
  }: {
    readonly keepPrevious: boolean;
    readonly failingPage?: number;
  }): MountedApp {
    const listPage = query.read({
      args: t.object({ page: t.int() }),
      returns: t.array(t.string()),
      run: async ({ page }) => {
        if (page === failingPage) throw new Error(`No page ${page}`);
        return [`page ${page}`];
      },
    });
    const Pages = component("Pages", {
      events: { next: null },
      ctx: { page: 1 },
      initial: "idle",
      states: {
        idle: {
          on: { next: { assign: (ctx) => ({ page: ctx.page + 1 }) } },
        },
      },
      queries: {
        rows: listPage.from(({ ctx }) => ({ page: ctx.page }), { keepPrevious }),
      },
      view: ({ queries }) => (
        <div>
          {queries.rows.match({
            loading: () => <p>Loading</p>,
            error: (error) => <p>{error.message}</p>,
            ready: (rows) => <p>{rows[0]}</p>,
          })}
          {queries.rows.isPrevious ? " (previous)" : ""}
        </div>
      ),
    });
    return mount(() => <Pages />, { queryCache: createQueryCache() });
  }

  function settle(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }
});
