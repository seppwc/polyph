import type { RouterHistory } from "./history";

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
