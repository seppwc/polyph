import { createEffect, splitProps, useContext, type JSX } from "solid-js";
import { insert, spread } from "solid-js/web";
import { assertRouteRef, type RouteRef } from "@polyph/router";
import { RouterContext } from "./router-context";

export interface LinkProps
  extends Omit<JSX.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  readonly to: RouteRef<any, any, any>;
  readonly replace?: boolean;
  readonly children?: JSX.Element;
}

function isModifiedEvent(event: MouseEvent): boolean {
  return (
    event.metaKey ||
    event.altKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.button !== 0
  );
}

export function Link(props: LinkProps): JSX.Element {
  const routerCtx = useContext(RouterContext);
  const [local, rest] = splitProps(props, ["to", "replace", "children", "onClick"]);
  const anchor = document.createElement("a");

  spread(anchor, rest, false, true);

  createEffect(() => {
    const target = local.to;
    assertRouteRef(target, "<Link to={...}>");
    anchor.setAttribute("href", target.path);
  });

  anchor.addEventListener("click", (event) => {
    if (typeof local.onClick === "function") {
      (local.onClick as (e: MouseEvent) => void)(event);
    }
    if (event.defaultPrevented) return;
    if (isModifiedEvent(event)) return;
    if (local.replace !== undefined && rest.target && rest.target !== "_self") return;
    if (rest.target && rest.target !== "_self") return;

    const target = local.to;
    assertRouteRef(target, "<Link to={...}>");

    if (routerCtx) {
      event.preventDefault();
      routerCtx.router.navigate(target, { replace: local.replace });
    }
  });

  insert(anchor, () => local.children);

  return anchor;
}
