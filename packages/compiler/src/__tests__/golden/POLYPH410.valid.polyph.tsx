import { component } from "polyph";

export const ValidInvoke = component("ValidInvoke", {
  initial: "loading",
  ctx: { error: null as string | null },
  states: {
    loading: {
      invoke: {
        run: async () => 1,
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
