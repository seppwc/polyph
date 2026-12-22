import { defineApi, t } from "@polyph/core";

export const listItems = defineApi.read({
  args: t.object({}),
  returns: t.array(t.string()),
  run: async () => {
    const res = await fetch("/api/items");
    return res.json();
  },
});
