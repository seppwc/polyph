import { mount } from "polyph";
import { App } from "./App.polyph";
import { SessionStore } from "./shared/session";

const target = document.getElementById("app");
if (!target) {
  throw new Error('Root element "#app" not found');
}

mount(() => App({}), {
  target,
  stores: [SessionStore],
  verify: true,
});
