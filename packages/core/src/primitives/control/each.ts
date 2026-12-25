import {
  createComputed,
  createMemo,
  createRoot,
  createSignal,
  getOwner,
  on,
  onCleanup,
  untrack,
  useContext,
  type Accessor,
  type JSX,
  type Owner,
  type Setter,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import {
  cloneReconcilable,
  isReconcilable,
} from "../../runtime/reactivity/reconcilable";
import {
  MountRegistryContext,
  type EachKey,
  type EachVerifyRecord,
} from "../../runtime/registry/registry";

export type { EachKey, EachVerifyRecord } from "../../runtime/registry/registry";

export interface EachProps<T> {
  readonly items: ReadonlyArray<T>;
  readonly key: (item: T, index: number) => EachKey;
  readonly children: (item: T, index: Accessor<number>) => JSX.Element;
}

interface EachEntry<T> {
  readonly nodes: Accessor<Node[]>;
  readonly setIndex: Setter<number>;
  /** Shows `item` in the existing row, or returns false if it needs a new one. */
  readonly update: (item: T) => boolean;
  readonly dispose: () => void;
}

function createEntry<T>(
  item: T,
  initialIndex: number,
  renderItem: EachProps<T>["children"],
  owner: Owner | null,
): EachEntry<T> {
  return createRoot((dispose) => {
    const [index, setIndex] = createSignal(initialIndex);
    let displayed = item;
    let update = (next: T): boolean => Object.is(next, item);

    if (isReconcilable(item)) {
      const [source, setSource] = createSignal<T>(item);
      const [row, setRow] = createStore<{ value: T }>({
        value: untrack(() => cloneReconcilable(item)),
      });
      createComputed(
        on(
          () => cloneReconcilable(source()),
          (next) => setRow("value", reconcile(next)),
          { defer: true },
        ),
      );
      displayed = row.value;
      update = (next) => {
        if (!isReconcilable(next) || Array.isArray(next) !== Array.isArray(item)) {
          return false;
        }
        setSource(() => next);
        return true;
      };
    }

    const rendered = untrack(() => renderItem(displayed, index));
    const nodes = createMemo(() => flattenToNodes(rendered));
    return { nodes, setIndex, update, dispose };
  }, owner);
}

function flattenToNodes(value: unknown, out: Node[] = []): Node[] {
  if (value == null || typeof value === "boolean") {
    return out;
  }
  if (value instanceof Node) {
    out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      flattenToNodes(item, out);
    }
    return out;
  }
  if (typeof value === "function") {
    return flattenToNodes((value as () => unknown)(), out);
  }
  out.push(document.createTextNode(String(value)));
  return out;
}

export function Each<T>(props: EachProps<T>): JSX.Element {
  if (typeof props.key !== "function") {
    throw new Error(
      "POLYPH610: <Each> requires a `key` prop function: <Each items={...} key={(item) => item.id}>.",
    );
  }

  const owner = getOwner();
  const registry = useContext(MountRegistryContext);
  const entries = new Map<EachKey, EachEntry<T>>();
  let currentNodes: Node[] = [];
  let currentKeys: EachKey[] = [];

  const verifyRecord: EachVerifyRecord = {
    getExpectedNodes: () => currentNodes,
    getKeys: () => currentKeys,
  };
  const unregisterEach = registry?.registerEach?.(verifyRecord);

  onCleanup(() => {
    unregisterEach?.();
    for (const entry of entries.values()) {
      entry.dispose();
    }
    entries.clear();
    currentNodes = [];
    currentKeys = [];
  });

  const orderedEntries = createMemo<ReadonlyArray<EachEntry<T>>>(() => {
    const items = props.items ?? [];
    const keyFn = props.key;
    const renderItem = props.children;

    if (typeof keyFn !== "function") {
      throw new Error(
        "POLYPH610: <Each> requires a `key` prop function: <Each items={...} key={(item) => item.id}>.",
      );
    }

    const nextEntries = new Map<EachKey, EachEntry<T>>();

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]!;
      const key = keyFn(item, i);
      if (nextEntries.has(key)) {
        throw new Error(
          `POLYPH610: Duplicate key "${String(key)}" in <Each>. Keys must be unique.`,
        );
      }

      const existing = entries.get(key);
      if (existing?.update(item)) {
        entries.delete(key);
        existing.setIndex(i);
        nextEntries.set(key, existing);
      } else {
        nextEntries.set(key, createEntry<T>(item, i, renderItem, owner));
      }
    }

    for (const stale of entries.values()) {
      stale.dispose();
    }
    entries.clear();
    for (const [key, entry] of nextEntries) {
      entries.set(key, entry);
    }

    currentKeys = Array.from(nextEntries.keys());
    return Array.from(nextEntries.values());
  });

  const mapped = createMemo<Node[]>(() => {
    currentNodes = orderedEntries().flatMap((entry) => entry.nodes());
    return currentNodes;
  });

  return mapped as unknown as JSX.Element;
}
