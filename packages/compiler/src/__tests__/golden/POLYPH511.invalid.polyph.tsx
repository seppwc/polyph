import { component, query, t } from "polyph";

const writeItem = query.write({
  args: t.object({}),
  returns: t.object({ ok: t.boolean() }),
  run: async () => ({ ok: true }),
});

export const InvalidQueryWrite = component("InvalidQueryWrite", {
  queries: { res: writeItem.from(() => ({})) },
  view: ({ queries }) =>
    queries.res.match({
      loading: () => <p>Loading</p>,
      error: (err, retry) => <button onClick={retry}>{err.message}</button>,
      ready: () => <p>Done</p>,
    }),
});
