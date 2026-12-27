import { Window } from "happy-dom";
import type { DomEnvironmentPort } from "../domain/ports";

/** Globals that component libraries use, besides the DOM interfaces. */
const DOM_GLOBALS = [
  "window",
  "document",
  "getComputedStyle",
  "getSelection",
  "matchMedia",
  "requestAnimationFrame",
  "cancelAnimationFrame",
];

/** Node has these too, but its events cannot be dispatched on DOM elements. */
const REPLACED_INTERFACES = ["Event", "CustomEvent"];

export class HappyDomEnvironment implements DomEnvironmentPort {
  acquire(): () => void {
    if (typeof globalThis.document !== "undefined") {
      return () => {};
    }

    const win = new Window({ url: "http://localhost/" });
    const keys = [...DOM_GLOBALS, ...REPLACED_INTERFACES, ...getMissingInterfaces(win)];
    const prev = new Map<string, unknown>();
    for (const key of keys) {
      prev.set(key, (globalThis as Record<string, unknown>)[key]);
      (globalThis as Record<string, unknown>)[key] =
        key === "window" ? win : (win as unknown as Record<string, unknown>)[key];
    }

    return () => {
      for (const key of keys) {
        const oldVal = prev.get(key);
        if (oldVal === undefined) {
          delete (globalThis as Record<string, unknown>)[key];
        } else {
          (globalThis as Record<string, unknown>)[key] = oldVal;
        }
      }
      void win.close();
    };
  }
}

/** Names what Node does not have, such as `HTMLElement` and `NodeFilter`. */
function getMissingInterfaces(win: Window): string[] {
  return Object.getOwnPropertyNames(win).filter(
    (name) => /^[A-Z]/.test(name) && !(name in globalThis),
  );
}
