import type { A11yExpectation, ExampleStep, MountedApp } from "polyph";
import { matchesAccessibleName } from "../domain/expectations";

const TAG_TO_ROLE: Record<string, string> = {
  button: "button",
  input: "textbox",
  a: "link",
};

export class DomStepper {
  private findElementForA11y(
    container: Element,
    target: A11yExpectation | string,
  ): Element | null {
    const query: A11yExpectation =
      typeof target === "string" ? { name: target } : target;

    const candidates = Array.from(container.querySelectorAll("*"));
    for (const el of candidates) {
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute("role") ?? TAG_TO_ROLE[tag];
      if (query.role !== undefined && role !== query.role) {
        continue;
      }
      const text =
        el.getAttribute("aria-label") ??
        el.getAttribute("placeholder") ??
        el.textContent?.trim() ??
        "";
      if (
        query.name !== undefined &&
        !matchesAccessibleName(text, query.name)
      ) {
        continue;
      }
      return el;
    }
    return null;
  }

  async execute(app: MountedApp, step: ExampleStep): Promise<void> {
    if ("send" in step) {
      app.send(step.send, step.payload);
      await app.flush();
      return;
    }
    if ("click" in step) {
      const el = this.findElementForA11y(app.container, step.click);
      if (!(el instanceof HTMLElement)) {
        throw new Error(
          `Could not find HTMLElement to click matching ${JSON.stringify(step.click)}.`,
        );
      }
      el.click();
      await app.flush();
      return;
    }
    if ("input" in step) {
      const el = this.findElementForA11y(app.container, step.input);
      if (
        !el ||
        !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)
      ) {
        throw new Error(
          `Could not find input element matching ${JSON.stringify(step.input)}.`,
        );
      }
      el.value = step.value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      await app.flush();
    }
  }
}
