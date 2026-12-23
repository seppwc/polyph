import { mount } from "polyph";
import "./app/styles";
import { App } from "./app/App.polyph";
import { PreferencesStore } from "./shared/stores/preferences";

const target = document.getElementById("app");
if (!target) {
  throw new Error('Root element "#app" not found');
}

mount(() => App({}), {
  target,
  stores: [PreferencesStore],
  verify: false,
});
