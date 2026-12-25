import { afterEach, describe, expect, it } from "vitest";
import { component, flushSync, mount, type MountedApp } from "../index";

describe("connect", () => {
  let app: MountedApp | undefined;

  afterEach(() => {
    app?.unmount();
    app = undefined;
  });

  it("gives access to attached elements by name and sends events", () => {
    const Field = component("Field", {
      initial: "blank",
      events: { measured: null },
      states: { blank: { on: { measured: { to: "measured" } } }, measured: {} },
      connect: ({ element, send }) => {
        if (element("name").isConnected) send("measured");
        return () => {};
      },
      view: ({ ref }) => <input ref={ref("name")} />,
    });

    app = mount(() => <Field />, { target: document.body });

    expect(app.snapshot().state).toBe("measured");
  });

  it("calls watch with the current value and with each change", () => {
    const seen: number[] = [];
    const Counter = component("Counter", {
      initial: "on",
      ctx: { count: 0, other: 0 },
      events: { count: null, other: null },
      states: {
        on: {
          on: {
            count: { assign: ({ count }) => ({ count: count + 1 }) },
            other: { assign: ({ other }) => ({ other: other + 1 }) },
          },
        },
      },
      connect: ({ ctx, watch }) => {
        watch(() => ctx.count, (count) => seen.push(count));
        return () => {};
      },
      view: () => <p />,
    });
    app = mount(() => <Counter />);

    app.send("other");
    flushSync();
    app.send("count");
    flushSync();

    expect(seen).toEqual([0, 1]);
  });

  it("runs the returned cleanup on unmount", () => {
    let isConnected = false;
    const Socket = component("Socket", {
      connect: () => {
        isConnected = true;
        return () => {
          isConnected = false;
        };
      },
      view: () => <p />,
    });
    const mounted = mount(() => <Socket />);
    const whileMounted = isConnected;

    mounted.unmount();

    expect([whileMounted, isConnected]).toEqual([true, false]);
  });

  it("rejects a missing cleanup and an unknown element", () => {
    const NoCleanup = component("NoCleanup", {
      // @ts-expect-error connect must return a cleanup function
      connect: () => {},
      view: () => <p />,
    });
    const NoElement = component("NoElement", {
      connect: ({ element }) => {
        element("chart");
        return () => {};
      },
      view: () => <p />,
    });

    expect(() => mount(() => <NoCleanup />)).toThrow("must return a function that undoes it");
    expect(() => mount(() => <NoElement />)).toThrow('No element named "chart"');
  });
});
