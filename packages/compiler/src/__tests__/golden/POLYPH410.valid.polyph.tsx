import { component } from "@polyph/core";

export const ValidInvoke = component("ValidInvoke", {
  initial: "loading",
  ctx: { error: null as string | null },
  states: {
    loading: {
      invoke: {
        src: async () => 1,
        onDone: { to: "ready" },
        onError: {
          to: "failed",
          assign: (_, env) => ({ error: env.error.message }),
        },
      },
    },
    ready: {},
    failed: {},
  },
  view: () => <div />,
});
