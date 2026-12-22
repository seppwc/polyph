import { component } from "@polyph/core";

export const InvalidFetch = component("InvalidFetch", {
  view: () => {
    fetch("/api/items");
    return <div />;
  },
});
