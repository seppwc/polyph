import { defineConfig } from "vite";
import { polyph } from "@polyph/compiler/vite";

export default defineConfig({
  plugins: [polyph()],
});
