import type { NodePath, types as BabelTypes } from "@babel/core";

type DefinitionProperty = NodePath<
  BabelTypes.ObjectProperty | BabelTypes.ObjectMethod
>;

/** Finds `key` in the definition of a `component(name, { ... })` call. */
export function findDefinitionProperty(
  call: NodePath<BabelTypes.CallExpression>,
  key: string,
): DefinitionProperty | undefined {
  if (!call.get("callee").isIdentifier({ name: "component" })) return undefined;
  const definition = call.get("arguments")[1];
  if (!definition?.isObjectExpression()) return undefined;

  for (const property of definition.get("properties")) {
    if (property.isSpreadElement()) continue;
    const propertyKey = property.get("key") as NodePath;
    if (propertyKey.isIdentifier({ name: key })) {
      return property as DefinitionProperty;
    }
  }
  return undefined;
}
