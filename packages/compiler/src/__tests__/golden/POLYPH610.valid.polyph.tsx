import { Each } from "@polyph/core";

export const ValidEach = (
  <Each items={[{ id: "1", name: "Alpha" }]} key={(item) => item.id}>
    {(item) => <span>{item.name}</span>}
  </Each>
);
