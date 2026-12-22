import { afterEach, describe, expect, it, vi } from "vitest";
import { TimerRegistry } from "../runtime/timer-registry";

describe("TimerRegistry", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("executes scheduled callback after delay when epoch matches", () => {
    vi.useFakeTimers();
    const registry = new TimerRegistry();
    const callback = vi.fn();

    registry.schedule(100, registry.epoch, callback);
    vi.advanceTimersByTime(99);
    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("cancels pending timers and increments epoch on invalidate()", () => {
    vi.useFakeTimers();
    const registry = new TimerRegistry();
    const callback = vi.fn();
    const initialEpoch = registry.epoch;

    registry.schedule(100, initialEpoch, callback);
    const nextEpoch = registry.invalidate();

    expect(nextEpoch).toBe(initialEpoch + 1);
    expect(registry.isCurrent(initialEpoch)).toBe(false);
    expect(registry.isCurrent(nextEpoch)).toBe(true);

    vi.advanceTimersByTime(200);
    expect(callback).not.toHaveBeenCalled();
  });

  it("cancels pending timers on clear() without incrementing epoch", () => {
    vi.useFakeTimers();
    const registry = new TimerRegistry();
    const callback = vi.fn();
    const initialEpoch = registry.epoch;

    registry.schedule(100, initialEpoch, callback);
    registry.clear();

    expect(registry.epoch).toBe(initialEpoch);
    vi.advanceTimersByTime(200);
    expect(callback).not.toHaveBeenCalled();
  });
});
