import React from "react";
import { Callout } from "nextra/components";

export function UnreleasedNote() {
  return (
    <Callout type="warning">
      This tutorial uses Polyph 0.3.0, which is on <code>main</code> but not yet
      on npm. The latest published version is 0.2.0, which lacks{" "}
      <code>form</code>, <code>tasks</code> and <code>mock</code>.
    </Callout>
  );
}
