import * as ts from "typescript";
import { MACHINE_BUILDERS } from "./polyph-scopes";
import { getPropertyNameText, getPropertyValue } from "./ts-ast";

export interface TransitionTarget {
  readonly stateName: string;
  readonly node: ts.StringLiteralLike;
}

/** What makes a state change: an event, a timer, or how a request ends. */
export interface TransitionNode {
  readonly trigger: string;
  readonly kind: "event" | "after" | "done" | "error";
  /** Undefined when the transition keeps the current state. */
  readonly to?: string;
}

export interface StateNode {
  readonly name: string;
  readonly nameNode: ts.Node;
  readonly handledEvents: ReadonlyArray<string>;
  readonly targets: ReadonlyArray<TransitionTarget>;
  readonly transitions: ReadonlyArray<TransitionNode>;
  /** Name of the endpoint that `invoke.run` calls. */
  readonly invokes?: string;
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
  ): Omit<StateNode, "name" | "nameNode"> {
    const state = this.asObject(config);
    if (!state) return { handledEvents: [], targets: [], transitions: [] };

    const targets: TransitionTarget[] = [];
    const handledEvents: string[] = [];
    const transitions: TransitionNode[] = [];
    let invokes: string | undefined;
    const read = (
      trigger: string,
      kind: TransitionNode["kind"],
      transition: ts.Expression | undefined,
    ): void => {
      const to = this.readTransition(transition, targets);
      transitions.push({ trigger, kind, ...(to ? { to } : {}) });
    };
    for (const [event, transition] of this.entries(state, "on")) {
      handledEvents.push(event);
      read(event, "event", transition);
    }
    for (const [delay, transition] of this.entries(state, "after")) {
      read(delay, "after", transition);
    }
    for (const [key, transition] of this.entries(state, "invoke")) {
      if (key === "onDone") read(key, "done", transition);
      if (key === "onError") read(key, "error", transition);
      if (key === "run" && transition) invokes = readEndpointName(transition);
    }
    return {
      handledEvents,
      targets,
      transitions,
      ...(invokes ? { invokes } : {}),
    };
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
  ): string | undefined {
    const object = this.asObject(transition);
    if (!object) return undefined;
    const target = getPropertyValue(object, "to");
    if (!target) return undefined;
    if (!ts.isStringLiteralLike(target)) {
      this.isPartial = true;
      return undefined;
    }
    targets.push({ stateName: target.text, node: target });
    return target.text;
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

/** The endpoint in `endpoint` or `endpoint.from(...)`. */
export function readEndpointName(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) return expression.text;
  if (
    ts.isCallExpression(expression) &&
    ts.isPropertyAccessExpression(expression.expression) &&
    expression.expression.name.text === "from"
  ) {
    return readEndpointName(expression.expression.expression);
  }
  return undefined;
}

function readKey(name: ts.PropertyName): string | undefined {
  return ts.isNumericLiteral(name) ? name.text : getPropertyNameText(name);
}
