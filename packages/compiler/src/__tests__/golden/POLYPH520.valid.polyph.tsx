import { component, query, t } from "polyph";

const getItem = query.read({
  args: t.object({ id: t.string() }),
  returns: t.string(),
  run: async ({ id }) => id,
});

export const DeclaredQuery = component("DeclaredQuery", {
  props: { id: t.string() },
  queries: { item: getItem.from(({ props }) => ({ id: props.id })) },
  view: ({ queries }) => <p>{queries.item.status}</p>,
});
