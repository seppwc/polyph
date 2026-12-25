import { createEffect, getOwner, on, onCleanup, onMount, runWithOwner } from "solid-js";

/** Names an element in `view` for use in `connect`. */
export type RefFactory = (name: string) => (element: Element) => void;

export interface ConnectTools {
  /** The element that `view` marked with `ref={ref(name)}`. */
  readonly element: <E extends Element = HTMLElement>(name: string) => E;
  /** Calls `onChange` now and each time the values read by `read` change. */
  readonly watch: <Value>(
    read: () => Value,
    onChange: (value: Value) => void,
  ) => void;
}

export type Connect<Context> = (context: Context & ConnectTools) => () => void;

/** Links a mounted component to things outside Polyph, such as DOM libraries. */
export class Connection {
  private readonly elements = new Map<string, Element>();

  constructor(private readonly componentName: string) {}

  readonly ref: RefFactory = (name) => (element) => {
    this.elements.set(name, element);
  };

  openOnMount<Context extends object>(
    connect: Connect<Context>,
    context: Context,
  ): void {
    const owner = getOwner();
    onMount(() => {
      const tools: ConnectTools = {
        element: <E extends Element>(name: string) => this.getElement(name) as E,
        watch: (read, onChange) =>
          runWithOwner(owner, () => createEffect(on(read, onChange))),
      };
      const disconnect: unknown = connect(
        Object.create(context, Object.getOwnPropertyDescriptors(tools)) as Context &
          ConnectTools,
      );
      if (typeof disconnect !== "function") {
        throw new Error(
          `connect of component "${this.componentName}" must return a function that undoes it.`,
        );
      }
      runWithOwner(owner, () => onCleanup(() => disconnect()));
    });
  }

  private getElement(name: string): Element {
    const element = this.elements.get(name);
    if (!element) {
      throw new Error(
        `No element named "${name}" in component "${this.componentName}": add ref={ref("${name}")} to an element that view always renders.`,
      );
    }
    return element;
  }
}
