import { afterEach, describe, expect, it, vi } from "vitest";
import { StateLifetime } from "../runtime/state-lifetime";

describe("StateLifetime", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("executes scheduled callback after delay when epoch matches", () => {
    vi.useFakeTimers();
    const lifetime = new StateLifetime();
    const callback = vi.fn();

    lifetime.schedule(100, lifetime.epoch, callback);
    vi.advanceTimersByTime(99);
    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("cancels pending timers and increments epoch on invalidate()", () => {
    vi.useFakeTimers();
    const lifetime = new StateLifetime();
    const callback = vi.fn();
    const initialEpoch = lifetime.epoch;

    lifetime.schedule(100, initialEpoch, callback);
    const nextEpoch = lifetime.invalidate();

    expect(nextEpoch).toBe(initialEpoch + 1);
    expect(lifetime.isCurrent(initialEpoch)).toBe(false);
    expect(lifetime.isCurrent(nextEpoch)).toBe(true);

    vi.advanceTimersByTime(200);
    expect(callback).not.toHaveBeenCalled();
  });

  it("cancels pending timers on clear() without incrementing epoch", () => {
    vi.useFakeTimers();
    const lifetime = new StateLifetime();
    const callback = vi.fn();
    const initialEpoch = lifetime.epoch;

    lifetime.schedule(100, initialEpoch, callback);
    lifetime.clear();

    expect(lifetime.epoch).toBe(initialEpoch);
    vi.advanceTimersByTime(200);
    expect(callback).not.toHaveBeenCalled();
  });

  it("waits the full delay when it exceeds the setTimeout limit", () => {
    vi.useFakeTimers();
    const lifetime = new StateLifetime();
    const callback = vi.fn();

    lifetime.schedule(3_000_000_000, lifetime.epoch, callback);
    vi.advanceTimersByTime(2_999_999_999);
    expect(callback).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
