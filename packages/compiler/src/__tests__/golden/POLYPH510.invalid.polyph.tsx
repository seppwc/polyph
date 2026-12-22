import { component, defineApi, query, t } from "@polyph/core";

const getItem = defineApi.read({
  args: t.object({}),
  returns: t.string(),
  run: async () => "ok",
});

export const InvalidMatch = component("InvalidMatch", {
  view: () => {
    const res = query(getItem, {});
    return res.match({
      loading: () => <p>Loading</p>,
      ready: (val) => <p>{val}</p>,
    });
  },
});
