import { component, defineApi, query, t } from "@polyph/core";

const readItem = defineApi.read({
  args: t.object({}),
  returns: t.string(),
  run: async () => "ok",
});

export const ValidQueryRead = component("ValidQueryRead", {
  view: () => {
    const res = query(readItem, {});
    return res.match({
      loading: () => <p>Loading</p>,
      error: (err, retry) => <button onClick={retry}>{err.message}</button>,
      ready: (val) => <p>{val}</p>,
    });
  },
});
