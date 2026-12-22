import { defineBuildConfig } from "unbuild";

export default defineBuildConfig({
  entries: ["src/index", "src/dom"],
  clean: true,
  declaration: true,
  rollup: {
    emitCJS: true,
  },
});
