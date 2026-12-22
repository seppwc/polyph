export class StoreEventBus {
  private readonly listenersByEvent = new Map<
    string,
    Set<(payload?: unknown) => void>
  >();

  subscribe(
    qualifiedEvent: string,
    listener: (payload?: unknown) => void,
  ): () => void {
    let listeners = this.listenersByEvent.get(qualifiedEvent);
    if (!listeners) {
      listeners = new Set();
      this.listenersByEvent.set(qualifiedEvent, listeners);
    }
    listeners.add(listener);
    return () => {
      const current = this.listenersByEvent.get(qualifiedEvent);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.listenersByEvent.delete(qualifiedEvent);
      }
    };
  }

  publish(storeName: string, eventName: string, payload?: unknown): void {
    const qualifiedEvent = `${storeName}.${eventName}`;
    const listeners = this.listenersByEvent.get(qualifiedEvent);
    if (!listeners || listeners.size === 0) return;
    for (const listener of Array.from(listeners)) {
      listener(payload);
    }
  }
}

export const defaultStoreEventBus = new StoreEventBus();
