import type { RouterHistory } from "./history";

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
