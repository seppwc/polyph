import {
  createMemo,
  createRoot,
  createSignal,
  getOwner,
  onCleanup,
  untrack,
  useContext,
  type Accessor,
  type JSX,
  type Setter,
} from "solid-js";
import { createStore, reconcile, type SetStoreFunction } from "solid-js/store";
import { MountRegistryContext } from "../runtime/component";

export type EachKey = string | number;

export interface EachProps<T> {
  readonly items: ReadonlyArray<T>;
  readonly key: (item: T, index: number) => EachKey;
  readonly children: (item: T, index: Accessor<number>) => JSX.Element;
}

interface EachEntry<T> {
  readonly key: EachKey;
  readonly isObject: boolean;
  readonly setBox?: SetStoreFunction<{ value: T }>;
  readonly setPrimitive?: Setter<T>;
  readonly setIndex: Setter<number>;
  readonly nodes: Node[];
  readonly dispose: () => void;
}

export interface EachVerifyRecord {
  readonly getExpectedNodes: () => Node[];
  readonly getKeys: () => EachKey[];
}

const activeEachRecords = new Set<EachVerifyRecord>();

export function getActiveEachRecords(): ReadonlySet<EachVerifyRecord> {
  return activeEachRecords;
}

function isObjectLike(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
  activeEachRecords.add(verifyRecord);
  const unregisterEach = registry?.registerEach?.(verifyRecord);

  onCleanup(() => {
    activeEachRecords.delete(verifyRecord);
    unregisterEach?.();
    for (const entry of entries.values()) {
      entry.dispose();
    }
    entries.clear();
    currentNodes = [];
    currentKeys = [];
  });

  const mapped = createMemo<Node[]>(() => {
    const items = props.items ?? [];
    const keyFn = props.key;
    const renderItem = props.children;

    if (typeof keyFn !== "function") {
      throw new Error(
        "POLYPH610: <Each> requires a `key` prop function: <Each items={...} key={(item) => item.id}>.",
      );
    }

    const nextEntries = new Map<EachKey, EachEntry<T>>();
    const nextNodes: Node[] = [];
    const nextKeys: EachKey[] = [];

    for (let i = 0; i < items.length; i += 1) {
      const item = items[i]!;
      const k = keyFn(item, i);
      if (nextEntries.has(k)) {
        throw new Error(
          `POLYPH610: Duplicate key "${String(k)}" in <Each>. Keys must be unique.`,
        );
      }
      nextKeys.push(k);

      const existing = entries.get(k);
      if (existing) {
        entries.delete(k);
        existing.setIndex(i);
        if (existing.isObject && existing.setBox && isObjectLike(item)) {
          existing.setBox("value", reconcile(item));
        } else if (existing.setPrimitive) {
          existing.setPrimitive(() => item);
        }
        nextEntries.set(k, existing);
        for (const node of existing.nodes) {
          nextNodes.push(node);
        }
      } else {
        const entry = createRoot((dispose) => {
          const [index, setIndex] = createSignal(i);
          const obj = isObjectLike(item);

          if (obj) {
            const [box, setBox] = createStore<{ value: T }>({ value: item });
            const rendered = untrack(() => renderItem(box.value, index));
            const nodes = flattenToNodes(rendered);
            return {
              key: k,
              isObject: true,
              setBox,
              setIndex,
              nodes,
              dispose,
            } satisfies EachEntry<T>;
          } else {
            const [prim, setPrim] = createSignal<T>(item);
            const rendered = untrack(() => renderItem(prim(), index));
            const nodes = flattenToNodes(rendered);
            return {
              key: k,
              isObject: false,
              setPrimitive: setPrim,
              setIndex,
              nodes,
              dispose,
            } satisfies EachEntry<T>;
          }
        }, owner);

        nextEntries.set(k, entry);
        for (const node of entry.nodes) {
          nextNodes.push(node);
        }
      }
    }

    for (const stale of entries.values()) {
      stale.dispose();
    }
    entries.clear();
    for (const [k, entry] of nextEntries) {
      entries.set(k, entry);
    }

    currentNodes = nextNodes;
    currentKeys = nextKeys;
    return nextNodes;
  });

  return mapped as unknown as JSX.Element;
}
