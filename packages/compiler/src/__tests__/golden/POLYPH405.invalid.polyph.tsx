import { component } from "polyph";

export const InvalidFetch = component("InvalidFetch", {
  view: () => {
    fetch("/api/items");
    return <div />;
  },
});
