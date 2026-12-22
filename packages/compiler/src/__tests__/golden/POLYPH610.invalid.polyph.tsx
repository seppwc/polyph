import { Each } from "@polyph/core";

export const InvalidEach = (
  <Each items={[{ id: "1", name: "Alpha" }]}>
    {(item) => <span>{item.name}</span>}
  </Each>
);
