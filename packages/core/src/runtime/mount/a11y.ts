export interface A11yNode {
  readonly role: string;
  readonly name: string;
  readonly disabled?: boolean;
  readonly checked?: boolean | "mixed";
  readonly expanded?: boolean;
  readonly selected?: boolean;
  readonly pressed?: boolean | "mixed";
  readonly required?: boolean;
  readonly invalid?: boolean;
  readonly level?: number;
  readonly children?: ReadonlyArray<A11yNode>;
}

const INPUT_ROLE_MAP: Record<string, string> = {
  button: "button",
  submit: "button",
  reset: "button",
  checkbox: "checkbox",
  radio: "radio",
  range: "slider",
  number: "spinbutton",
  search: "searchbox",
};

const TAG_ROLE_MAP: Record<string, string> = {
  button: "button",
  textarea: "textbox",
  select: "combobox",
  ul: "list",
  ol: "list",
  li: "listitem",
  nav: "navigation",
  main: "main",
  header: "banner",
  footer: "contentinfo",
  aside: "complementary",
  form: "form",
  table: "table",
  dialog: "dialog",
};

function isElementHidden(el: Element): boolean {
  if (el.hasAttribute("hidden")) return true;
  if (el.getAttribute("aria-hidden") === "true") return true;
  const styleAttr = el.getAttribute("style");
  if (styleAttr) {
    const normalized = styleAttr.replace(/\s+/g, "").toLowerCase();
    if (
      normalized.includes("display:none") ||
      normalized.includes("visibility:hidden")
    ) {
      return true;
    }
  }
  return false;
}

function getImplicitRole(el: Element): string | null {
  const tag = el.tagName.toLowerCase();
  if (tag === "a") {
    return el.hasAttribute("href") ? "link" : null;
  }
  if (tag === "img") {
    const alt = el.getAttribute("alt");
    return alt !== null && alt !== "" ? "img" : null;
  }
  if (tag === "input") {
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    return INPUT_ROLE_MAP[type] ?? "textbox";
  }
  if (/^h[1-6]$/.test(tag)) {
    return "heading";
  }
  return TAG_ROLE_MAP[tag] ?? null;
}

function getRole(el: Element): string | null {
  const explicit = el.getAttribute("role")?.trim().split(/\s+/)[0];
  if (explicit && explicit !== "none" && explicit !== "presentation") {
    return explicit;
  }
  if (explicit === "none" || explicit === "presentation") {
    return null;
  }
  return getImplicitRole(el);
}

const NAME_FROM_CONTENT_ROLES = new Set([
  "button",
  "link",
  "heading",
  "listitem",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "treeitem",
  "cell",
  "columnheader",
  "rowheader",
  "gridcell",
  "tooltip",
]);

function getVisibleText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? "";
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as Element;
    if (isElementHidden(el)) return "";
    let text = "";
    for (const child of Array.from(el.childNodes)) {
      text +=
        child.nodeType === Node.ELEMENT_NODE
          ? ` ${getVisibleText(child)} `
          : getVisibleText(child);
    }
    return text;
  }
  return "";
}

function getLabelTextByIds(root: Element, idsAttr: string): string {
  const doc = root.ownerDocument;
  const parts: string[] = [];
  for (const id of idsAttr.trim().split(/\s+/)) {
    if (!id) continue;
    const target = doc?.getElementById(id) ?? root.querySelector(`#${id}`);
    if (!target) continue;
    const text = getVisibleText(target).replace(/\s+/g, " ").trim();
    if (text) parts.push(text);
  }
  return parts.join(" ");
}

function getAccessibleName(el: Element, root: Element, role: string): string {
  const ariaLabel = el.getAttribute("aria-label")?.trim();
  if (ariaLabel) return ariaLabel;

  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const fromIds = getLabelTextByIds(root, labelledBy);
    if (fromIds) return fromIds;
  }

  const tag = el.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") {
    const id = el.getAttribute("id");
    if (id) {
      const label = root.querySelector(`label[for="${id}"]`);
      const labelText = label ? getVisibleText(label).replace(/\s+/g, " ").trim() : "";
      if (labelText) return labelText;
    }
    const parentLabel = el.closest("label");
    if (parentLabel) {
      const cloneText = getVisibleText(parentLabel).replace(/\s+/g, " ").trim();
      if (cloneText) return cloneText;
    }
    if (tag === "input") {
      const type = (el.getAttribute("type") ?? "text").toLowerCase();
      if (type === "button" || type === "submit" || type === "reset") {
        const val = el.getAttribute("value")?.trim();
        if (val) return val;
      }
    }
    const placeholder = el.getAttribute("placeholder")?.trim();
    if (placeholder) return placeholder;
  }

  if (tag === "img") {
    const alt = el.getAttribute("alt")?.trim();
    if (alt) return alt;
  }

  const title = el.getAttribute("title")?.trim();
  if (title) return title;

  if (!NAME_FROM_CONTENT_ROLES.has(role)) {
    return "";
  }

  return getVisibleText(el).replace(/\s+/g, " ").trim();
}

function parseTriState(
  val: string | null,
): boolean | "mixed" | undefined {
  if (val === "true") return true;
  if (val === "false") return false;
  if (val === "mixed") return "mixed";
  return undefined;
}

function parseBoolAttr(val: string | null): boolean | undefined {
  if (val === "true") return true;
  if (val === "false") return false;
  return undefined;
}

function buildA11yNode(
  el: Element,
  root: Element,
): ReadonlyArray<A11yNode> {
  if (isElementHidden(el)) {
    return [];
  }

  const childNodes: A11yNode[] = [];
  for (let i = 0; i < el.children.length; i += 1) {
    const child = el.children[i]!;
    childNodes.push(...buildA11yNode(child, root));
  }

  const role = getRole(el);
  if (!role) {
    return childNodes;
  }

  const name = getAccessibleName(el, root, role);
  const tag = el.tagName.toLowerCase();
  const isDisabled =
    Boolean((el as HTMLButtonElement).disabled) ||
    el.getAttribute("aria-disabled") === "true";

  let checked: boolean | "mixed" | undefined;
  if (tag === "input") {
    const type = (el.getAttribute("type") ?? "").toLowerCase();
    if (type === "checkbox" || type === "radio") {
      checked = Boolean((el as HTMLInputElement).checked);
    }
  }
  const ariaChecked = parseTriState(el.getAttribute("aria-checked"));
  if (ariaChecked !== undefined) {
    checked = ariaChecked;
  }

  const expanded = parseBoolAttr(el.getAttribute("aria-expanded"));
  const selected = parseBoolAttr(el.getAttribute("aria-selected"));
  const pressed = parseTriState(el.getAttribute("aria-pressed"));
  const required =
    el.hasAttribute("required") || el.getAttribute("aria-required") === "true"
      ? true
      : undefined;
  const invalid =
    el.getAttribute("aria-invalid") === "true" ? true : undefined;

  let level: number | undefined;
  if (role === "heading") {
    const ariaLevel = el.getAttribute("aria-level");
    if (ariaLevel && !Number.isNaN(Number(ariaLevel))) {
      level = Number(ariaLevel);
    } else if (/^h([1-6])$/.test(tag)) {
      level = Number(tag.slice(1));
    }
  }

  const node: A11yNode = {
    role,
    name,
    ...(isDisabled ? { disabled: true } : {}),
    ...(checked !== undefined ? { checked } : {}),
    ...(expanded !== undefined ? { expanded } : {}),
    ...(selected !== undefined ? { selected } : {}),
    ...(pressed !== undefined ? { pressed } : {}),
    ...(required ? { required } : {}),
    ...(invalid ? { invalid } : {}),
    ...(level !== undefined ? { level } : {}),
    ...(childNodes.length > 0 ? { children: childNodes } : {}),
  };

  return [node];
}

export function extractA11yTree(container: Element): ReadonlyArray<A11yNode> {
  const result: A11yNode[] = [];
  for (let i = 0; i < container.children.length; i += 1) {
    result.push(...buildA11yNode(container.children[i]!, container));
  }
  return result;
}

export interface AccessibleElement {
  readonly element: Element;
  /** `null` for elements that have no role, such as a plain `<div>`. */
  readonly role: string | null;
  readonly name: string;
}

/**
 * Lists the visible elements in `container`, in document order, with the same
 * roles and names as the snapshot's `a11y` tree. Elements without a role are
 * named by their text.
 */
export function listAccessibleElements(
  container: Element,
): ReadonlyArray<AccessibleElement> {
  const visit = (element: Element): AccessibleElement[] => {
    if (isElementHidden(element)) return [];
    const role = getRole(element);
    const name = role
      ? getAccessibleName(element, container, role)
      : getVisibleText(element).replace(/\s+/g, " ").trim();
    return [
      { element, role, name },
      ...Array.from(element.children).flatMap(visit),
    ];
  };
  return Array.from(container.children).flatMap(visit);
}
