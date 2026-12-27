import { onCleanup } from "solid-js";

/**
 * Returns a function that runs a task now, or after the click if the pointer is
 * pressed. Moving the page between press and release makes the browser drop the click.
 */
export function createAfterPress(): (task: () => void) => void {
  if (typeof document === "undefined") return (task) => task();

  let isPressed = false;
  let waiting: Array<() => void> = [];

  const handlePress = (event: PointerEvent) => {
    isPressed = event.button === 0 && !isInSelect(event.target);
  };
  const handleRelease = () => {
    isPressed = false;
    const tasks = waiting;
    waiting = [];
    // The browser sends `click` right after `pointerup`.
    if (tasks.length > 0) setTimeout(() => tasks.forEach((task) => task()));
  };

  const page = document;
  page.addEventListener("pointerdown", handlePress, true);
  page.addEventListener("pointerup", handleRelease, true);
  page.addEventListener("pointercancel", handleRelease, true);
  onCleanup(() => {
    page.removeEventListener("pointerdown", handlePress, true);
    page.removeEventListener("pointerup", handleRelease, true);
    page.removeEventListener("pointercancel", handleRelease, true);
  });

  return (task) => {
    if (isPressed) waiting.push(task);
    else task();
  };
}

/** Browsers may not report the release after a press opens a `<select>`. */
function isInSelect(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("select") !== null;
}
