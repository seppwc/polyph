import * as ts from "typescript";
import {
  getMachineDefinition,
  readMachineGraph,
  type MachineGraph,
} from "../ast/machine-definition";
import { getPropertyNameText, getPropertyValue } from "../ast/ts-ast";
import { suggestName } from "../suggest-name";
import type { DiagnosticRule } from "./types";

export const missingStateRule: DiagnosticRule = {
  id: "POLYPH412",
  visit(node, ctx) {
    const definition = getMachineDefinition(node);
    const graph = definition && readMachineGraph(definition);
    if (!graph) return;

    const stateNames = graph.states.map(({ name }) => name);
    if (hasUnknownStateNames(graph)) return;
    const targets = graph.states.flatMap((state) => state.targets);
    if (graph.initial) targets.push(graph.initial);

    for (const { stateName, node: target } of targets) {
      if (stateNames.includes(stateName)) continue;
      const suggestion = suggestName(stateName, stateNames);
      ctx.report(target, {
        code: "POLYPH412",
        severity: "error",
        message: suggestion
          ? `State "${stateName}" does not exist; did you mean "${suggestion}"?`
          : `State "${stateName}" does not exist.`,
        why: `"to" and "initial" must name a key of "states" (${stateNames.join(", ")}); anything else throws when the component mounts.`,
        fix: suggestion
          ? {
              kind: "safe",
              description: `Change "${stateName}" to "${suggestion}".`,
              replacement: `"${suggestion}"`,
              target: target.getText(ctx.sourceFile),
            }
          : {
              kind: "hint",
              description: `Add the missing state to "states", or use an existing one.`,
              replacement: `${stateName}: {},`,
              target: target.getText(ctx.sourceFile),
            },
      });
    }
  },
};

export const unreachableStateRule: DiagnosticRule = {
  id: "POLYPH413",
  visit(node, ctx) {
    const definition = getMachineDefinition(node);
    const graph = definition && readMachineGraph(definition);
    if (!graph?.initial || graph.isPartial) return;
    const { stateName: initial } = graph.initial;
    if (!graph.states.some(({ name }) => name === initial)) return;

    const reachable = collectReachableStates(graph, initial);
    for (const { name, nameNode } of graph.states) {
      if (reachable.has(name)) continue;
      ctx.report(nameNode, {
        code: "POLYPH413",
        severity: "warning",
        message: `State "${name}" can never be entered.`,
        why: `No transition from "${initial}" leads to "${name}", so its behavior never runs.`,
        fix: {
          kind: "hint",
          description: `Add a transition to "${name}", or remove the state.`,
          replacement: `{ to: "${name}" }`,
          target: name,
        },
      });
    }
  },
};

export const unhandledEventRule: DiagnosticRule = {
  id: "POLYPH414",
  visit(node, ctx) {
    const definition = getMachineDefinition(node);
    const graph = definition && readMachineGraph(definition);
    if (!graph || graph.isPartial) return;
    const events = getPropertyValue(graph.definition, "events");
    if (!events || !ts.isObjectLiteralExpression(events)) return;

    const handled = new Set([
      ...graph.states.flatMap(({ handledEvents }) => handledEvents),
      ...readKeys(getPropertyValue(graph.definition, "tasks")),
    ]);
    for (const property of events.properties) {
      const eventName = property.name && getPropertyNameText(property.name);
      if (!property.name || !eventName || handled.has(eventName)) continue;
      ctx.report(property.name, {
        code: "POLYPH414",
        severity: "warning",
        message: `Event "${eventName}" is declared but no state handles it.`,
        why: "Sending an event that no state handles does nothing, so the control that sends it appears broken.",
        fix: {
          kind: "hint",
          description: `Handle "${eventName}" in a state's "on", or remove it from "events".`,
          replacement: `on: { ${eventName}: { to: "..." } }`,
          target: eventName,
        },
      });
    }
  },
};

export const taskEventConflictRule: DiagnosticRule = {
  id: "POLYPH415",
  visit(node, ctx) {
    const definition = getMachineDefinition(node);
    const tasks = definition && readKeys(getPropertyValue(definition, "tasks"));
    if (!tasks || tasks.length === 0) return;
    for (const state of readMachineGraph(definition)?.states ?? []) {
      for (const eventName of state.handledEvents) {
        if (!tasks.includes(eventName)) continue;
        ctx.report(state.nameNode, {
          code: "POLYPH415",
          severity: "error",
          message: `Event "${eventName}" starts a task, so "on.${eventName}" in state "${state.name}" never runs.`,
          why: "An event goes either to its task or to the current state, never to both.",
          fix: {
            kind: "hint",
            description: `Remove "${eventName}" from "on", or run its request with "invoke" instead of "tasks".`,
            replacement: `tasks: { ${eventName}: { run: endpoint.from(({ event }) => ({ id: event })) } }`,
            target: state.name,
          },
        });
      }
    }
  },
};

export const machineGraphRules: ReadonlyArray<DiagnosticRule> = [
  missingStateRule,
  unreachableStateRule,
  unhandledEventRule,
  taskEventConflictRule,
];

function hasUnknownStateNames({ definition, states }: MachineGraph): boolean {
  const statesNode = getPropertyValue(definition, "states");
  return (
    !statesNode ||
    !ts.isObjectLiteralExpression(statesNode) ||
    statesNode.properties.length !== states.length
  );
}

function collectReachableStates(
  graph: MachineGraph,
  initial: string,
): ReadonlySet<string> {
  const reachable = new Set([initial]);
  for (const name of reachable) {
    const state = graph.states.find((candidate) => candidate.name === name);
    for (const { stateName } of state?.targets ?? []) reachable.add(stateName);
  }
  return reachable;
}

function readKeys(expression: ts.Expression | undefined): string[] {
  if (!expression || !ts.isObjectLiteralExpression(expression)) return [];
  return expression.properties.flatMap(
    ({ name }) => (name && getPropertyNameText(name)) ?? [],
  );
}
