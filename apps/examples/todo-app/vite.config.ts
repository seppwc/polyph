import { defineConfig } from "vite";
import vaporcss from "@vaporcss/plugin/vite";
import { polyph } from "@polyph/compiler/vite";
import { todoApiDevPlugin } from "./todo-api-dev-plugin";

export default defineConfig({
  plugins: [
    todoApiDevPlugin(),
    vaporcss(),
    polyph(),
  ],
});
