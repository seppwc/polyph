import { defineConfig } from "vite";
import vaporcss from "@vaporcss/plugin/vite";
import { polyph } from "@polyph/compiler/vite";
import { todoApiDevPlugin } from "./todo-api-dev-plugin";

export default defineConfig({
  plugins: [
    todoApiDevPlugin(),
    vaporcss(),
    {
      name: "vaporcss:dev-entry",
      apply: "serve",
      transform(code, id) {
        if (id.endsWith("/src/main.ts")) {
          return `${code}\nimport "virtual:vapor-dev.css";\n`;
        }
        return null;
      },
    },
    polyph(),
  ],
});
