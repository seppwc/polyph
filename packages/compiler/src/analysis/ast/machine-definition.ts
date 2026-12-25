import * as ts from "typescript";
import { MACHINE_BUILDERS } from "./polyph-scopes";
import { getPropertyNameText, getPropertyValue } from "./ts-ast";

export interface TransitionTarget {
  readonly stateName: string;
  readonly node: ts.StringLiteralLike;
}

export interface StateNode {
  readonly name: string;
  readonly nameNode: ts.Node;
  readonly handledEvents: ReadonlyArray<string>;
  readonly targets: ReadonlyArray<TransitionTarget>;
}

/** A machine's states and transitions, as far as the source spells them out. */
export interface MachineGraph {
  readonly definition: ts.ObjectLiteralExpression;
  readonly initial: TransitionTarget | undefined;
  readonly states: ReadonlyArray<StateNode>;
  /** Whether spreads or computed values may add states or transitions. */
  readonly isPartial: boolean;
}

/** The definition object of a `component`, `store` or `machine` call. */
export function getMachineDefinition(
  node: ts.Node,
): ts.ObjectLiteralExpression | undefined {
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) {
    return undefined;
  }
  const builder = node.expression.text;
  if (!MACHINE_BUILDERS.has(builder)) return undefined;
  const definition = node.arguments[builder === "machine" ? 0 : 1];
  return definition && ts.isObjectLiteralExpression(definition)
    ? definition
    : undefined;
}

export function readMachineGraph(
  definition: ts.ObjectLiteralExpression,
): MachineGraph | undefined {
  const statesNode = getPropertyValue(definition, "states");
  if (!statesNode || !ts.isObjectLiteralExpression(statesNode)) {
    return undefined;
  }

  const reader = new TransitionReader();
  const states: StateNode[] = [];
  for (const property of statesNode.properties) {
    const name = property.name && getPropertyNameText(property.name);
    if (!name || !property.name) {
      reader.isPartial = true;
      continue;
    }
    const config = ts.isPropertyAssignment(property)
      ? property.initializer
      : undefined;
    states.push({
      name,
      nameNode: property.name,
      ...reader.readState(config),
    });
  }

  const initialNode = getPropertyValue(definition, "initial");
  return {
    definition,
    initial:
      initialNode && ts.isStringLiteralLike(initialNode)
        ? { stateName: initialNode.text, node: initialNode }
        : undefined,
    states,
    isPartial: reader.isPartial,
  };
}

class TransitionReader {
  isPartial = false;

  readState(
    config: ts.Expression | undefined,
  ): Pick<StateNode, "handledEvents" | "targets"> {
    const state = this.asObject(config);
    if (!state) return { handledEvents: [], targets: [] };

    const targets: TransitionTarget[] = [];
    const handledEvents: string[] = [];
    for (const [event, transition] of this.entries(state, "on")) {
      handledEvents.push(event);
      this.readTransition(transition, targets);
    }
    for (const [, transition] of this.entries(state, "after")) {
      this.readTransition(transition, targets);
    }
    for (const [key, transition] of this.entries(state, "invoke")) {
      if (key === "onDone" || key === "onError") {
        this.readTransition(transition, targets);
      }
    }
    return { handledEvents, targets };
  }

  private entries(
    state: ts.ObjectLiteralExpression,
    field: string,
  ): Array<readonly [string, ts.Expression | undefined]> {
    const value = getPropertyValue(state, field);
    if (!value) return [];
    const object = this.asObject(value);
    if (!object) return [];
    return object.properties.flatMap((property) => {
      const name = property.name && readKey(property.name);
      if (name === undefined) {
        this.isPartial = true;
        return [];
      }
      return [
        [
          name,
          ts.isPropertyAssignment(property) ? property.initializer : undefined,
        ] as const,
      ];
    });
  }

  private readTransition(
    transition: ts.Expression | undefined,
    targets: TransitionTarget[],
  ): void {
    const object = this.asObject(transition);
    if (!object) return;
    const target = getPropertyValue(object, "to");
    if (!target) return;
    if (ts.isStringLiteralLike(target)) {
      targets.push({ stateName: target.text, node: target });
    } else {
      this.isPartial = true;
    }
  }

  private asObject(
    expression: ts.Expression | undefined,
  ): ts.ObjectLiteralExpression | undefined {
    if (
      expression &&
      ts.isObjectLiteralExpression(expression) &&
      !expression.properties.some(ts.isSpreadAssignment)
    ) {
      return expression;
    }
    this.isPartial = true;
    return undefined;
  }
}

function readKey(name: ts.PropertyName): string | undefined {
  return ts.isNumericLiteral(name) ? name.text : getPropertyNameText(name);
}
