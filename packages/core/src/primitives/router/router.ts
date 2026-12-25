import { createRenderEffect, createSignal, onCleanup, useContext, type JSX } from "solid-js";
import type { RouteMatch, RouterInstance } from "@polyph/router";
import { scheduleUpdate } from "../../runtime/mount/scheduler";
import { MountRegistryContext } from "../../runtime/registry/registry";
import { Outlet } from "./outlet";
import { OutletContext, RouterContext } from "./router-context";

export interface RouterProps {
  readonly router: RouterInstance;
  readonly fallback?: JSX.Element;
}

export function Router(props: RouterProps): JSX.Element {
  const registry = useContext(MountRegistryContext);

  const unregisterRouter = registry?.registerRouter?.(props.router);
  const [match, setMatch] = createSignal<RouteMatch>(props.router.current);

  const unsub = props.router.subscribe((nextMatch) => {
    scheduleUpdate(() => {
      setMatch(() => nextMatch);
    });
  });

  const initialTitle = document.title;
  createRenderEffect(() => {
    document.title = match().title ?? initialTitle;
  });

  onCleanup(() => {
    document.title = initialTitle;
    unsub();
    unregisterRouter?.();
  });

  return RouterContext.Provider({
    value: {
      router: props.router,
      match,
    },
    get children() {
      return OutletContext.Provider({
        value: () => match().matched,
        get children() {
          return Outlet({ fallback: props.fallback });
        },
      });
    },
  });
}
