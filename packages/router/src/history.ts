import type { RouterHistory } from "./types";

export interface BrowserWindowLike {
  readonly location: { readonly pathname: string; readonly search: string };
  readonly history: {
    pushState(data: unknown, unused: string, url?: string | null): void;
    replaceState(data: unknown, unused: string, url?: string | null): void;
    back(): void;
  };
  addEventListener(type: "popstate", listener: () => void): void;
  removeEventListener(type: "popstate", listener: () => void): void;
}

export function getBrowserWindow(): BrowserWindowLike | undefined {
  const g = globalThis as { window?: BrowserWindowLike };
  return g.window;
}

export function createMemoryHistory(initialPath = "/"): RouterHistory {
  const entries: string[] = [initialPath];
  let index = 0;
  const listeners = new Set<(path: string) => void>();

  return {
    get location() {
      return entries[index] ?? "/";
    },
    push(path: string) {
      if (index < entries.length - 1) {
        entries.splice(index + 1);
      }
      entries.push(path);
      index = entries.length - 1;
    },
    replace(path: string) {
      entries[index] = path;
    },
    back() {
      if (index > 0) {
        index -= 1;
        const next = entries[index] ?? "/";
        for (const listener of listeners) {
          listener(next);
        }
      }
    },
    listen(listener: (path: string) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function createBrowserHistory(): RouterHistory {
  const readLocation = (): string => {
    const win = getBrowserWindow();
    if (!win) return "/";
    return `${win.location.pathname}${win.location.search}`;
  };

  return {
    get location() {
      return readLocation();
    },
    push(path: string) {
      getBrowserWindow()?.history.pushState(null, "", path);
    },
    replace(path: string) {
      getBrowserWindow()?.history.replaceState(null, "", path);
    },
    back() {
      getBrowserWindow()?.history.back();
    },
    listen(listener: (path: string) => void) {
      const win = getBrowserWindow();
      if (!win) {
        return () => {};
      }
      const onPopState = (): void => {
        listener(readLocation());
      };
      win.addEventListener("popstate", onPopState);
      return () => {
        win.removeEventListener("popstate", onPopState);
      };
    },
  };
}
