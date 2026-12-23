import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TodoList } from "../workspaces/react/src/tasks/task-01-list/TodoList";
import { TodoDetail } from "../workspaces/react/src/tasks/task-02-detail/TodoDetail";
import { EditTodoForm } from "../workspaces/react/src/tasks/task-03-prefilled-edit/EditTodoForm";
import { TodoDeleteList } from "../workspaces/react/src/tasks/task-04-optimistic-delete/TodoDeleteList";
import { OnboardingWizard } from "../workspaces/react/src/tasks/task-05-wizard/OnboardingWizard";
import { GuardedApp } from "../workspaces/react/src/tasks/task-06-guarded-route/GuardedApp";
import { SearchableList } from "../workspaces/react/src/tasks/task-07-search-filter/SearchableList";

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("task-01-list", () => {
  it("task-01-list: [a11y] renders loading status with role=status while fetching", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    renderWithQuery(<TodoList />);
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("Loading todos...");
  });

  it("task-01-list: [async] renders error alert and retries successfully", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "boom" }, 500))
      .mockResolvedValueOnce(
        jsonResponse([{ id: "1", title: "Write tests", done: false }]),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderWithQuery(<TodoList />);

    const alert = await screen.findByRole("alert");
    expect(alert).toBeTruthy();

    const retryBtn = screen.getByRole("button", { name: "Retry" });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(document.body.textContent).toContain("Write tests");
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("task-01-list: [state] renders empty state when list is empty", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse([])));
    renderWithQuery(<TodoList />);
    await waitFor(() => {
      expect(document.body.textContent).toContain("No todos yet.");
    });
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
    renderWithQuery(<TodoDetail id="42" />);

    const heading = await screen.findByRole("heading", { name: "Ship MVP" });
    expect(heading).toBeTruthy();
    expect(document.querySelector("article")).not.toBeNull();
    expect(document.body.textContent).toContain("Verify CLI");
    expect(document.body.textContent).toContain("Completed");
  });

  it("task-02-detail: [async] shows error alert and retries on failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "missing" }, 404))
      .mockResolvedValueOnce(
        jsonResponse({ id: "42", title: "Recovered", notes: "Ok", done: false }),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderWithQuery(<TodoDetail id="42" />);

    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(document.body.textContent).toContain("Recovered");
      expect(document.body.textContent).toContain("Pending");
    });
  });
});

describe("task-03-prefilled-edit", () => {
  it("task-03-prefilled-edit: [state] prefills values, guards empty submit, and resets", async () => {
    renderWithQuery(
      <EditTodoForm todo={{ id: "1", title: "Initial", done: false }} />,
    );

    const input = screen.getByLabelText("Todo title") as HTMLInputElement;
    const checkbox = screen.getByLabelText("Completed") as HTMLInputElement;
    expect(input.value).toBe("Initial");
    expect(checkbox.checked).toBe(false);

    fireEvent.change(input, { target: { value: "   " } });
    const saveBtn = screen.getByRole("button", { name: /Save/ }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "Changed" } });
    fireEvent.click(checkbox);

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(input.value).toBe("Initial");
    expect(checkbox.checked).toBe(false);
  });

  it("task-03-prefilled-edit: [async] disables during save, preserves draft on error, and calls onSaved", async () => {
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
    renderWithQuery(
      <EditTodoForm
        todo={{ id: "1", title: "Initial", done: false }}
        onSaved={onSaved}
      />,
    );

    const input = screen.getByLabelText("Todo title") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Updated title" } });

    const form = document.querySelector("form")!;
    fireEvent.submit(form);

    await screen.findByRole("alert");
    expect(input.value).toBe("Updated title");

    fireEvent.submit(form);
    await waitFor(() => {
      const btn = screen.getByRole("button", { name: /Saving|Save/ }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    });

    await act(async () => {
      resolveSave(jsonResponse({ id: "1", title: "Updated title", done: false }));
    });

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledWith({
        id: "1",
        title: "Updated title",
        done: false,
      });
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

    renderWithQuery(<TodoDeleteList />);

    await waitFor(() => {
      expect(document.body.textContent).toContain("Keep me");
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete Keep me" }));

    await waitFor(() => {
      expect(document.body.textContent).not.toContain("Keep me");
    });

    await act(async () => {
      rejectDelete();
    });

    await waitFor(() => {
      expect(document.body.textContent).toContain("Keep me");
      expect(screen.getByRole("alert")).toBeTruthy();
    });
  });

  it("task-04-optimistic-delete: [a11y] exposes Delete <title> accessible button labels", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse([{ id: "1", title: "Buy milk", done: false }]),
      ),
    );
    renderWithQuery(<TodoDeleteList />);
    const btn = await screen.findByRole("button", { name: "Delete Buy milk" });
    expect(btn).toBeTruthy();
  });
});

describe("task-05-wizard", () => {
  it("task-05-wizard: [state] enforces guards and preserves values across Back", async () => {
    renderWithQuery(<OnboardingWizard />);

    const nextBtn = screen.getByRole("button", { name: "Next" }) as HTMLButtonElement;
    expect(nextBtn.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Ada Lovelace" },
    });
    expect(nextBtn.disabled).toBe(false);
    fireEvent.click(nextBtn);

    const finishBtn = screen.getByRole("button", { name: "Finish" }) as HTMLButtonElement;
    expect(finishBtn.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Role"), {
      target: { value: "Engineer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe(
      "Ada Lovelace",
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect((screen.getByLabelText("Role") as HTMLInputElement).value).toBe(
      "Engineer",
    );
  });

  it("task-05-wizard: [async] handles submit error without losing data and succeeds on retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "Server busy" }, 500))
      .mockResolvedValueOnce(
        jsonResponse({ ok: true, name: "Ada Lovelace", role: "Engineer" }),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderWithQuery(<OnboardingWizard />);

    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Ada Lovelace" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));

    fireEvent.change(screen.getByLabelText("Role"), {
      target: { value: "Engineer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));

    await screen.findByRole("alert");
    expect((screen.getByLabelText("Role") as HTMLInputElement).value).toBe(
      "Engineer",
    );

    fireEvent.click(screen.getByRole("button", { name: "Finish" }));

    await waitFor(() => {
      expect(document.body.textContent).toContain("Welcome, Ada Lovelace (Engineer)!");
    });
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

    renderWithQuery(<GuardedApp initialPath="/dashboard" />);

    await screen.findByRole("heading", { name: "Sign in" });

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "ada@polyph.dev" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "secret123" },
    });
    fireEvent.submit(document.querySelector("form")!);

    await screen.findByRole("heading", { name: "Dashboard" });
    expect(document.body.textContent).toContain("ada@polyph.dev");

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await screen.findByRole("heading", { name: "Sign in" });
  });

  it("task-06-guarded-route: [a11y] renders not-found heading on unknown route", async () => {
    renderWithQuery(<GuardedApp initialPath="/does-not-exist" />);
    await screen.findByRole("heading", { name: "Page not found" });
  });
});

describe("task-07-search-filter", () => {
  it("task-07-search-filter: [async] debounces search and ignores stale out-of-order responses", async () => {
    vi.useFakeTimers();

    let resolveFirst!: (res: Response) => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse([{ id: "1", title: "Alpha", status: "open" }]),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(
        jsonResponse([{ id: "2", title: "Beta Match", status: "open" }]),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderWithQuery(<SearchableList />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(document.body.textContent).toContain("Alpha");

    const searchInput = screen.getByLabelText("Search items") as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "a" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(220);
    });

    fireEvent.change(searchInput, { target: { value: "ab" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(220);
    });

    expect(document.body.textContent).toContain("Beta Match");

    await act(async () => {
      resolveFirst(jsonResponse([{ id: "99", title: "Stale Result", status: "open" }]));
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(document.body.textContent).toContain("Beta Match");
    expect(document.body.textContent).not.toContain("Stale Result");
  });

  it("task-07-search-filter: [state] Clear button resets search input", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse([{ id: "1", title: "Alpha", status: "open" }]),
      ),
    );
    renderWithQuery(<SearchableList />);

    await waitFor(() => {
      expect(document.body.textContent).toContain("Alpha");
    });

    const searchInput = screen.getByLabelText("Search items") as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "hello" } });

    const clearBtn = screen.getByRole("button", { name: "Clear" });
    fireEvent.click(clearBtn);
    expect(searchInput.value).toBe("");
  });
});
