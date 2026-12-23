import { mount } from "polyph";
import "./app/styles";
import { App } from "./app/App.polyph";
import { SessionStore } from "./shared/stores/session";

const target = document.getElementById("app");
if (!target) {
  throw new Error('Root element "#app" not found');
}

mount(() => App({}), {
  target,
  stores: [SessionStore],
  verify: true,
});
