import { Window } from "happy-dom";
import type { DomEnvironmentPort } from "../domain/ports";

const DOM_GLOBALS = [
  "window",
  "document",
  "Node",
  "Element",
  "HTMLElement",
  "HTMLButtonElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "HTMLSelectElement",
  "HTMLAnchorElement",
  "Event",
  "MouseEvent",
  "KeyboardEvent",
  "InputEvent",
  "MutationObserver",
] as const;

export class HappyDomEnvironment implements DomEnvironmentPort {
  acquire(): () => void {
    if (typeof globalThis.document !== "undefined") {
      return () => {};
    }

    const win = new Window({ url: "http://localhost/" });
    const prev = new Map<string, unknown>();
    for (const key of DOM_GLOBALS) {
      prev.set(key, (globalThis as Record<string, unknown>)[key]);
      (globalThis as Record<string, unknown>)[key] =
        key === "window" ? win : (win as unknown as Record<string, unknown>)[key];
    }

    return () => {
      for (const key of DOM_GLOBALS) {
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
