import { component } from "polyph";

export const InvalidInvoke = component("InvalidInvoke", {
  initial: "loading",
  states: {
    loading: {
      invoke: {
        run: async () => 1,
        onDone: { to: "ready" },
      },
    },
    ready: {},
  },
  view: () => <div />,
});
