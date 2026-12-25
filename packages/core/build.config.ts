import { defineBuildConfig } from "unbuild";

export default defineBuildConfig({
  entries: ["src/index", "src/dom", "src/jsx-runtime"],
  clean: true,
  declaration: true,
  rollup: {
    emitCJS: true,
  },
});
