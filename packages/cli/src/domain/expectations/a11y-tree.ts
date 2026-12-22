import type { A11yExpectation, A11yNode } from "polyph";

export function matchesAccessibleName(
  actual: string,
  expected: string | RegExp,
): boolean {
  return expected instanceof RegExp ? expected.test(actual) : actual === expected;
}

export function flattenA11yTree(nodes: ReadonlyArray<A11yNode>): A11yNode[] {
  const result: A11yNode[] = [];
  const visit = (list: ReadonlyArray<A11yNode>): void => {
    for (const node of list) {
      result.push(node);
      if (node.children && node.children.length > 0) {
        visit(node.children);
      }
    }
  };
  visit(nodes);
  return result;
}

export function matchesA11yNode(
  node: A11yNode,
  query: A11yExpectation,
): boolean {
  if (query.role !== undefined && node.role !== query.role) return false;
  if (query.name !== undefined && !matchesAccessibleName(node.name, query.name)) {
    return false;
  }
  if (query.disabled !== undefined && Boolean(node.disabled) !== query.disabled) {
    return false;
  }
  if (query.checked !== undefined && node.checked !== query.checked) return false;
  if (query.expanded !== undefined && node.expanded !== query.expanded) {
    return false;
  }
  if (query.selected !== undefined && node.selected !== query.selected) {
    return false;
  }
  if (query.pressed !== undefined && node.pressed !== query.pressed) return false;
  if (query.required !== undefined && Boolean(node.required) !== query.required) {
    return false;
  }
  if (query.invalid !== undefined && Boolean(node.invalid) !== query.invalid) {
    return false;
  }
  if (query.level !== undefined && node.level !== query.level) return false;
  return true;
}
