import { component, defineApi, query, t } from "@polyph/core";

const getItem = defineApi.read({
  args: t.object({}),
  returns: t.string(),
  run: async () => "ok",
});

export const ValidMatch = component("ValidMatch", {
  view: () => {
    const res = query(getItem, {});
    return res.match({
      loading: () => <p>Loading</p>,
      error: (err, retry) => <button onClick={retry}>{err.message}</button>,
      ready: (val) => <p>{val}</p>,
    });
  },
});
