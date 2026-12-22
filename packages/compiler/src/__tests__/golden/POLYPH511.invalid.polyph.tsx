import { component, defineApi, query, t } from "@polyph/core";

const writeItem = defineApi.write({
  args: t.object({}),
  returns: t.object({ ok: t.boolean() }),
  run: async () => ({ ok: true }),
});

export const InvalidQueryWrite = component("InvalidQueryWrite", {
  view: () => {
    const res = query(writeItem, {});
    return res.match({
      loading: () => <p>Loading</p>,
      error: (err, retry) => <button onClick={retry}>{err.message}</button>,
      ready: () => <p>Done</p>,
    });
  },
});
