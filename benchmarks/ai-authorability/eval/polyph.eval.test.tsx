import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  flushSync,
  getDefaultQueryCache,
  mount,
  Scope,
  type MountedApp,
} from "polyph";
import { createSessionStore } from "../workspaces/polyph/src/shared/session";
import { TodoList } from "../workspaces/polyph/src/tasks/task-01-list/TodoList.polyph";
import { TodoDetail } from "../workspaces/polyph/src/tasks/task-02-detail/TodoDetail.polyph";
import { EditTodoForm } from "../workspaces/polyph/src/tasks/task-03-prefilled-edit/EditTodoForm.polyph";
import { TodoDeleteList } from "../workspaces/polyph/src/tasks/task-04-optimistic-delete/TodoDeleteList.polyph";
import { OnboardingWizard } from "../workspaces/polyph/src/tasks/task-05-wizard/OnboardingWizard.polyph";
import { GuardedApp } from "../workspaces/polyph/src/tasks/task-06-guarded-route/GuardedApp.polyph";
import { SearchableList } from "../workspaces/polyph/src/tasks/task-07-search-filter/SearchableList.polyph";

let mountedApps: MountedApp[] = [];

function mountApp(el: () => Parameters<typeof mount>[0]): MountedApp {
  const app = mount(el);
  mountedApps.push(app);
  return app;
}

async function flushTicks(ticks = 6): Promise<void> {
  for (let i = 0; i < ticks; i += 1) {
    await Promise.resolve();
    flushSync();
  }
  if (vi.isFakeTimers()) {
    await vi.advanceTimersByTimeAsync(10);
    flushSync();
  } else {
    await new Promise((resolve) => setTimeout(resolve, 10));
    flushSync();
  }
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function getByRoleAndText(
  root: ParentNode,
  role: string,
  text?: string | RegExp,
): HTMLElement | null {
  const byRole = Array.from(root.querySelectorAll(`[role="${role}"]`)) as HTMLElement[];
  const implicit: HTMLElement[] = [];
  if (role === "button") {
    implicit.push(...(Array.from(root.querySelectorAll("button")) as HTMLElement[]));
  } else if (role === "heading") {
    implicit.push(...(Array.from(root.querySelectorAll("h1,h2,h3,h4,h5,h6")) as HTMLElement[]));
  }
  const all = [...byRole, ...implicit];
  for (const el of all) {
    if (!text) return el;
    const content = el.textContent?.trim() ?? "";
    const label = el.getAttribute("aria-label") ?? "";
    if (typeof text === "string") {
      if (content.includes(text) || label.includes(text)) return el;
    } else if (text.test(content) || text.test(label)) {
      return el;
    }
  }
  return null;
}

function getInputByLabel(root: ParentNode, label: string): HTMLInputElement {
  const el = root.querySelector(`input[aria-label="${label}"]`);
  if (!el || !(el instanceof HTMLInputElement)) {
    throw new Error(`Input with aria-label="${label}" not found`);
  }
  return el;
}

function setInputValue(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
}

function setCheckboxValue(input: HTMLInputElement, checked: boolean): void {
  input.checked = checked;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

beforeEach(() => {
  getDefaultQueryCache().clear();
  vi.useRealTimers();
});

afterEach(() => {
  for (const app of mountedApps) {
    app.unmount();
  }
  mountedApps = [];
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("task-01-list", () => {
  it("task-01-list: [a11y] renders loading status with role=status while fetching", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const app = mountApp(() => <TodoList />);
    await flushTicks();
    const status = getByRoleAndText(app.container, "status", "Loading todos...");
    expect(status).not.toBeNull();
  });

  it("task-01-list: [async] renders error alert and retries successfully", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "boom" }, 500))
      .mockResolvedValueOnce(
        jsonResponse([{ id: "1", title: "Write tests", done: false }]),
      );
    vi.stubGlobal("fetch", fetchMock);

    const app = mountApp(() => <TodoList />);
    await flushTicks(10);

    const alert = getByRoleAndText(app.container, "alert");
    expect(alert).not.toBeNull();

    const retryBtn = getByRoleAndText(app.container, "button", "Retry");
    expect(retryBtn).not.toBeNull();
    retryBtn!.click();
    await flushTicks(10);

    expect(app.container.textContent).toContain("Write tests");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("task-01-list: [state] renders empty state when list is empty", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse([])));
    const app = mountApp(() => <TodoList />);
    await flushTicks(10);
    expect(app.container.textContent).toContain("No todos yet.");
  });
});

describe("task-02-detail", () => {
  it("task-02-detail: [a11y] renders heading and article semantics when ready", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ id: "42", title: "Ship MVP", notes: "Verify CLI", done: true }),
      ),
    );
    const app = mountApp(() => <TodoDetail id="42" />);
    await flushTicks(10);

    expect(app.container.querySelector("article")).not.toBeNull();
    const heading = getByRoleAndText(app.container, "heading", "Ship MVP");
    expect(heading).not.toBeNull();
    expect(app.container.textContent).toContain("Verify CLI");
    expect(app.container.textContent).toContain("Completed");
  });

  it("task-02-detail: [async] shows error alert and retries on failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "missing" }, 404))
      .mockResolvedValueOnce(
        jsonResponse({ id: "42", title: "Recovered", notes: "Ok", done: false }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const app = mountApp(() => <TodoDetail id="42" />);
    await flushTicks(10);

    expect(getByRoleAndText(app.container, "alert")).not.toBeNull();
    const retryBtn = getByRoleAndText(app.container, "button", "Retry");
    expect(retryBtn).not.toBeNull();
    retryBtn!.click();
    await flushTicks(10);

    expect(app.container.textContent).toContain("Recovered");
    expect(app.container.textContent).toContain("Pending");
  });
});

describe("task-03-prefilled-edit", () => {
  it("task-03-prefilled-edit: [state] prefills values, guards empty submit, and resets", async () => {
    const app = mountApp(() => (
      <EditTodoForm todo={{ id: "1", title: "Initial", done: false }} />
    ));
    await flushTicks();

    const input = getInputByLabel(app.container, "Todo title");
    const checkbox = getInputByLabel(app.container, "Completed");
    expect(input.value).toBe("Initial");
    expect(checkbox.checked).toBe(false);

    setInputValue(input, "   ");
    const saveBtn = getByRoleAndText(app.container, "button", /Save/) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    setInputValue(input, "Changed");
    setCheckboxValue(checkbox, true);

    const resetBtn = getByRoleAndText(app.container, "button", "Reset") as HTMLButtonElement;
    resetBtn.click();
    await flushTicks();

    expect(input.value).toBe("Initial");
    expect(checkbox.checked).toBe(false);
  });

  it("task-03-prefilled-edit: [async] disables during save, preserves draft on error, and emits onSaved", async () => {
    let resolveSave!: (res: Response) => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "fail" }, 500))
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveSave = resolve;
          }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const onSaved = vi.fn();
    const app = mountApp(() => (
      <EditTodoForm
        todo={{ id: "1", title: "Initial", done: false }}
        onSaved={onSaved}
      />
    ));
    await flushTicks();

    const input = getInputByLabel(app.container, "Todo title");
    setInputValue(input, "Updated title");

    const form = app.container.querySelector("form")!;
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await flushTicks(10);

    expect(getByRoleAndText(app.container, "alert")).not.toBeNull();
    expect(input.value).toBe("Updated title");

    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await flushTicks(2);

    const saveBtn = getByRoleAndText(app.container, "button", /Saving|Save/) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    resolveSave(jsonResponse({ id: "1", title: "Updated title", done: false }));
    await flushTicks(10);

    expect(onSaved).toHaveBeenCalledWith({
      id: "1",
      title: "Updated title",
      done: false,
    });
  });
});

describe("task-04-optimistic-delete", () => {
  it("task-04-optimistic-delete: [async] optimistically removes item and rolls back on failure", async () => {
    let rejectDelete!: () => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse([
          { id: "1", title: "Keep me", done: false },
          { id: "2", title: "Other", done: true },
        ]),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((_resolve, reject) => {
            rejectDelete = () => reject(new Error("Network error"));
          }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const app = mountApp(() => <TodoDeleteList />);
    await flushTicks(10);

    expect(app.container.textContent).toContain("Keep me");
    const delBtn = getByRoleAndText(
      app.container,
      "button",
      "Delete Keep me",
    ) as HTMLButtonElement;
    expect(delBtn).not.toBeNull();
    delBtn.click();
    await flushTicks(4);

    // Optimistically removed before server responds
    expect(app.container.textContent).not.toContain("Keep me");

    // Reject delete -> rolls back
    rejectDelete();
    await flushTicks(10);

    expect(app.container.textContent).toContain("Keep me");
    expect(getByRoleAndText(app.container, "alert")).not.toBeNull();
  });

  it("task-04-optimistic-delete: [a11y] exposes Delete <title> accessible button labels", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse([{ id: "1", title: "Buy milk", done: false }]),
      ),
    );
    const app = mountApp(() => <TodoDeleteList />);
    await flushTicks(10);

    const btn = app.container.querySelector('button[aria-label="Delete Buy milk"]');
    expect(btn).not.toBeNull();
  });
});

describe("task-05-wizard", () => {
  it("task-05-wizard: [state] enforces guards and preserves values across Back", async () => {
    const app = mountApp(() => <OnboardingWizard />);
    await flushTicks();

    const nextBtn = getByRoleAndText(app.container, "button", "Next") as HTMLButtonElement;
    expect(nextBtn.disabled).toBe(true);

    const nameInput = getInputByLabel(app.container, "Full name");
    setInputValue(nameInput, "Ada Lovelace");
    expect(nextBtn.disabled).toBe(false);
    nextBtn.click();
    await flushTicks();

    const finishBtn = getByRoleAndText(app.container, "button", "Finish") as HTMLButtonElement;
    expect(finishBtn.disabled).toBe(true);

    const roleInput = getInputByLabel(app.container, "Role");
    setInputValue(roleInput, "Engineer");

    const backBtn = getByRoleAndText(app.container, "button", "Back") as HTMLButtonElement;
    backBtn.click();
    await flushTicks();

    expect(getInputByLabel(app.container, "Full name").value).toBe("Ada Lovelace");
    (getByRoleAndText(app.container, "button", "Next") as HTMLButtonElement).click();
    await flushTicks();

    expect(getInputByLabel(app.container, "Role").value).toBe("Engineer");
  });

  it("task-05-wizard: [async] handles submit error without losing data and succeeds on retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "Server busy" }, 500))
      .mockResolvedValueOnce(
        jsonResponse({ ok: true, name: "Ada Lovelace", role: "Engineer" }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const app = mountApp(() => <OnboardingWizard />);
    await flushTicks();

    setInputValue(getInputByLabel(app.container, "Full name"), "Ada Lovelace");
    (getByRoleAndText(app.container, "button", "Next") as HTMLButtonElement).click();
    await flushTicks();

    setInputValue(getInputByLabel(app.container, "Role"), "Engineer");
    (getByRoleAndText(app.container, "button", "Finish") as HTMLButtonElement).click();
    await flushTicks(10);

    expect(getByRoleAndText(app.container, "alert")).not.toBeNull();
    expect(getInputByLabel(app.container, "Role").value).toBe("Engineer");

    (getByRoleAndText(app.container, "button", "Finish") as HTMLButtonElement).click();
    await flushTicks(10);

    expect(app.container.textContent).toContain("Welcome, Ada Lovelace (Engineer)!");
  });
});

describe("task-06-guarded-route", () => {
  it("task-06-guarded-route: [state] redirects guest from /dashboard to /login, then allows login and logout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ userId: "u1", email: "ada@polyph.dev", token: "tok" }),
      ),
    );

    const session = createSessionStore();
    const app = mountApp(() => (
      <Scope stores={{ session }}>
        <GuardedApp initialPath="/dashboard" />
      </Scope>
    ));
    await flushTicks(6);

    expect(getByRoleAndText(app.container, "heading", "Sign in")).not.toBeNull();

    setInputValue(getInputByLabel(app.container, "Email"), "ada@polyph.dev");
    setInputValue(getInputByLabel(app.container, "Password"), "secret123");

    const form = app.container.querySelector("form")!;
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await flushTicks(10);

    expect(getByRoleAndText(app.container, "heading", "Dashboard")).not.toBeNull();
    expect(app.container.textContent).toContain("ada@polyph.dev");

    const logoutBtn = getByRoleAndText(app.container, "button", "Log out") as HTMLButtonElement;
    logoutBtn.click();
    await flushTicks(10);

    expect(getByRoleAndText(app.container, "heading", "Sign in")).not.toBeNull();
  });

  it("task-06-guarded-route: [a11y] renders not-found heading on unknown route", async () => {
    const session = createSessionStore();
    const app = mountApp(() => (
      <Scope stores={{ session }}>
        <GuardedApp initialPath="/does-not-exist" />
      </Scope>
    ));
    await flushTicks(6);

    expect(getByRoleAndText(app.container, "heading", "Page not found")).not.toBeNull();
  });
});

describe("task-07-search-filter", () => {
  it("task-07-search-filter: [async] debounces search and ignores stale out-of-order responses", async () => {
    vi.useFakeTimers();

    let resolveFirst!: (res: Response) => void;
    const fetchMock = vi
      .fn()
      // initial mount load
      .mockResolvedValueOnce(
        jsonResponse([{ id: "1", title: "Alpha", status: "open" }]),
      )
      // first search ("a") - slow
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      // second search ("ab") - fast
      .mockResolvedValueOnce(
        jsonResponse([{ id: "2", title: "Beta Match", status: "open" }]),
      );
    vi.stubGlobal("fetch", fetchMock);

    const app = mountApp(() => <SearchableList />);
    await flushTicks(6);
    expect(app.container.textContent).toContain("Alpha");

    const searchInput = getInputByLabel(app.container, "Search items");
    setInputValue(searchInput, "a");
    vi.advanceTimersByTime(220);
    await flushTicks(4);

    setInputValue(searchInput, "ab");
    vi.advanceTimersByTime(220);
    await flushTicks(8);

    expect(app.container.textContent).toContain("Beta Match");

    // Stale first response resolves late -> must NOT overwrite "Beta Match"
    resolveFirst(jsonResponse([{ id: "99", title: "Stale Result", status: "open" }]));
    await flushTicks(8);

    expect(app.container.textContent).toContain("Beta Match");
    expect(app.container.textContent).not.toContain("Stale Result");
  });

  it("task-07-search-filter: [state] Clear button resets search input", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse([{ id: "1", title: "Alpha", status: "open" }]),
      ),
    );
    const app = mountApp(() => <SearchableList />);
    await flushTicks(6);

    const searchInput = getInputByLabel(app.container, "Search items");
    setInputValue(searchInput, "hello");
    const clearBtn = getByRoleAndText(app.container, "button", "Clear") as HTMLButtonElement;
    expect(clearBtn).not.toBeNull();
    clearBtn.click();
    await flushTicks(4);

    expect(searchInput.value).toBe("");
  });
});
