import type * as CoreModule from "polyph";
import type {
  A11yExpectation,
  AccessibleElement,
  ExampleStep,
  MountedApp,
} from "polyph";
import { matchesAccessibleName } from "../domain/expectations";
import type { DomStepperPort } from "../domain/ports";

function isHtmlElement(element: Element): element is HTMLElement {
  return element instanceof HTMLElement;
}

function isTextField(
  element: Element,
): element is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  );
}

/**
 * Finds the element a step refers to. Elements with a role win over plain
 * wrappers with the same text; among wrappers, the innermost wins.
 */
function findElement<Match extends Element>(
  elements: ReadonlyArray<AccessibleElement>,
  target: A11yExpectation | string,
  isCandidate: (element: Element) => element is Match,
): Match | undefined {
  const { role, name } =
    typeof target === "string" ? { role: undefined, name: target } : target;
  const matches: Array<{ element: Match; role: string | null }> = [];
  for (const candidate of elements) {
    const { element } = candidate;
    if (
      isCandidate(element) &&
      (role === undefined || candidate.role === role) &&
      (name === undefined || matchesAccessibleName(candidate.name, name))
    ) {
      matches.push({ element, role: candidate.role });
    }
  }

  const withRole = matches.find((match) => match.role !== null);
  if (withRole) return withRole.element;
  return matches.find(
    ({ element }) =>
      !matches.some(
        (other) => other.element !== element && element.contains(other.element),
      ),
  )?.element;
}

export class DomStepper implements DomStepperPort {
  async execute(
    app: MountedApp,
    step: ExampleStep,
    coreMod: typeof CoreModule,
  ): Promise<void> {
    if ("send" in step) {
      app.send(step.send, step.payload);
    } else if ("click" in step) {
      this.click(coreMod.listAccessibleElements(app.container), step.click);
    } else {
      this.input(
        coreMod.listAccessibleElements(app.container),
        step.input,
        step.value,
      );
    }
    await app.flush();
  }

  private click(
    elements: ReadonlyArray<AccessibleElement>,
    target: A11yExpectation | string,
  ): void {
    const element = findElement(elements, target, isHtmlElement);
    if (!element) {
      throw new Error(
        `Could not find HTMLElement to click matching ${JSON.stringify(target)}.`,
      );
    }
    element.click();
  }

  private input(
    elements: ReadonlyArray<AccessibleElement>,
    target: A11yExpectation | string,
    value: string,
  ): void {
    const field = findElement(elements, target, isTextField);
    if (!field) {
      throw new Error(
        `Could not find input element matching ${JSON.stringify(target)}.`,
      );
    }
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    if (field instanceof HTMLSelectElement) {
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
}
