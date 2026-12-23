/// <reference types="vite/client" />
import type { JSX as PolyphJSX } from "polyph";

declare global {
  namespace JSX {
    type Element = PolyphJSX.Element;
    interface ElementChildrenAttribute {
      children: {};
    }
    interface IntrinsicElements extends PolyphJSX.IntrinsicElements {}
  }
}
