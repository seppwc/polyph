import { component } from "@polyph/core";

export const InvalidInvoke = component("InvalidInvoke", {
  initial: "loading",
  states: {
    loading: {
      invoke: {
        src: async () => 1,
        onDone: { to: "ready" },
      },
    },
    ready: {},
  },
  view: () => <div />,
});
