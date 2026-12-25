import { component, query, t } from "polyph";

const getItem = query.read({
  args: t.object({ id: t.string() }),
  returns: t.string(),
  run: async ({ id }) => id,
});

export const QueryInView = component("QueryInView", {
  props: { id: t.string() },
  view: ({ props }) => <p>{query(getItem, { id: props.id }).status}</p>,
});
