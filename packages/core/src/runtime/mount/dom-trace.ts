import { BoundedLog } from "./bounded-log";

export interface DomWriteTraceEvent {
  readonly type: "dom:write";
  readonly mutation: "attributes" | "characterData" | "childList";
  readonly target: string;
  readonly attributeName?: string | null;
  readonly oldValue?: string | null;
  readonly newValue?: string | null;
  readonly addedCount?: number;
  readonly removedCount?: number;
  readonly timestamp: number;
}

function describeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement;
    return parent ? `${describeNode(parent)}/#text` : "#text";
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    const testId = el.getAttribute("data-testid");
    if (testId) return `${tag}[data-testid="${testId}"]`;
    if (el.id) return `${tag}#${el.id}`;
    return tag;
  }
  return node.nodeName.toLowerCase();
}

export class DomWriteTracker {
  private readonly events: BoundedLog<DomWriteTraceEvent>;
  private readonly observer: MutationObserver | null = null;

  constructor(container: Element, maxLength?: number) {
    this.events = new BoundedLog(maxLength);
    if (typeof MutationObserver === "undefined") {
      return;
    }
    this.observer = new MutationObserver((records) => {
      this.recordMutations(records);
    });
    this.observer.observe(container, {
      childList: true,
      subtree: true,
      characterData: true,
      characterDataOldValue: true,
      attributes: true,
      attributeOldValue: true,
    });
  }

  private recordMutations(records: MutationRecord[]): void {
    const timestamp = Date.now();
    for (const rec of records) {
      if (rec.type === "attributes") {
        const attrName = rec.attributeName;
        const el = rec.target as Element;
        const newValue = attrName ? el.getAttribute(attrName) : null;
        this.events.push({
          type: "dom:write",
          mutation: "attributes",
          target: describeNode(rec.target),
          attributeName: attrName,
          oldValue: rec.oldValue,
          newValue,
          timestamp,
        });
      } else if (rec.type === "characterData") {
        this.events.push({
          type: "dom:write",
          mutation: "characterData",
          target: describeNode(rec.target),
          oldValue: rec.oldValue,
          newValue: rec.target.textContent,
          timestamp,
        });
      } else if (rec.type === "childList") {
        this.events.push({
          type: "dom:write",
          mutation: "childList",
          target: describeNode(rec.target),
          addedCount: rec.addedNodes.length,
          removedCount: rec.removedNodes.length,
          timestamp,
        });
      }
    }
  }

  drain(): ReadonlyArray<DomWriteTraceEvent> {
    if (this.observer) {
      const pending = this.observer.takeRecords();
      if (pending.length > 0) {
        this.recordMutations(pending);
      }
    }
    return this.events.entries();
  }

  disconnect(): void {
    this.observer?.disconnect();
  }
}
