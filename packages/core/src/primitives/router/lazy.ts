import { createMemo, createSignal, onCleanup, type JSX } from "solid-js";
import { scheduleUpdate } from "../../runtime/mount/scheduler";

export type LazyComponent<Props> = (props: Props) => JSX.Element;

export interface LazyOptions {
  /** Shown while the code loads. Nothing by default. */
  readonly loading?: () => JSX.Element;
  /**
   * Shown when the code cannot be loaded. Without it the error goes to the
   * nearest `<Boundary>`.
   */
  readonly error?: (error: Error, retry: () => void) => JSX.Element;
}

type LoadState<Props> =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly error: Error }
  | { readonly status: "ready"; readonly component: LazyComponent<Props> };

/**
 * Loads a page's code when it is first shown, as its own bundle.
 *
 * @example
 * route("/settings", {
 *   component: lazy(() => import("./Settings.polyph").then((m) => m.Settings)),
 * })
 */
export function lazy<Props>(
  load: () => Promise<LazyComponent<Props>>,
  options: LazyOptions = {},
): LazyComponent<Props> {
  let loaded: LoadState<Props> | undefined;

  return function Lazy(props) {
    const [state, setState] = createSignal<LoadState<Props>>(
      loaded ?? { status: "loading" },
    );
    let disposed = false;
    onCleanup(() => {
      disposed = true;
    });

    const update = (next: LoadState<Props>): void => {
      if (next.status === "ready") loaded = next;
      scheduleUpdate(() => {
        if (!disposed) setState(next);
      });
    };
    const start = (): void => {
      load().then(
        (component) => update({ status: "ready", component }),
        (reason: unknown) =>
          update({
            status: "error",
            error: reason instanceof Error ? reason : new Error(String(reason)),
          }),
      );
    };
    const retry = (): void => {
      update({ status: "loading" });
      start();
    };
    if (!loaded) start();

    const rendered = createMemo<JSX.Element>(() => {
      const current = state();
      switch (current.status) {
        case "loading":
          return options.loading?.() ?? null;
        case "error":
          if (!options.error) throw current.error;
          return options.error(current.error, retry);
        case "ready":
          return current.component(props);
      }
    });
    return rendered as unknown as JSX.Element;
  };
}
