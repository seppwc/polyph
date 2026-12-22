import { mount } from "polyph";
import "./styles";
import { App } from "./components/App.polyph";
import { SessionStore } from "./stores/session";

const target = document.getElementById("app");
if (!target) {
  throw new Error('Root element "#app" not found');
}

mount(() => App({}), {
  target,
  stores: [SessionStore],
  verify: true,
});
