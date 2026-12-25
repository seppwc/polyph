import { component, query, t } from "polyph";

const getItem = query.read({
  args: t.object({}),
  returns: t.string(),
  run: async () => "ok",
});

export const InvalidMatch = component("InvalidMatch", {
  queries: { res: getItem.from(() => ({})) },
  view: ({ queries }) =>
    queries.res.match({
      loading: () => <p>Loading</p>,
      ready: (val) => <p>{val}</p>,
    }),
});
