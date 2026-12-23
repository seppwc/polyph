import { defineConfig } from "vite";
import vaporcss from "@vaporcss/plugin/vite";
import { polyph } from "@polyph/compiler/vite";
import { habitApiDevPlugin } from "./habit-api-dev-plugin";

export default defineConfig({
  plugins: [
    habitApiDevPlugin(),
    vaporcss(),
    polyph(),
  ],
});
