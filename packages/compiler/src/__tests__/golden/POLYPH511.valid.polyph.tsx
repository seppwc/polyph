import { component, query, t } from "polyph";

const readItem = query.read({
  args: t.object({}),
  returns: t.string(),
  run: async () => "ok",
});

export const ValidQueryRead = component("ValidQueryRead", {
  queries: { res: readItem.from(() => ({})) },
  view: ({ queries }) =>
    queries.res.match({
      loading: () => <p>Loading</p>,
      error: (err, retry) => <button onClick={retry}>{err.message}</button>,
      ready: (val) => <p>{val}</p>,
    }),
});
