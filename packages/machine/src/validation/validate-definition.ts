import { isStandardSchema } from "@polyph/schema";
import type {
  EventsSchemaMap,
  MachineDefinition,
  StateConfig,
} from "../contracts/types";

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateTransition(
  transition: unknown,
  states: Record<string, unknown>,
  location: string,
): void {
  if (!isPlainObject(transition)) {
    throw new Error(
      `Invalid transition at ${location}: transitions must be plain objects { to?, guard?, assign?, effect? }`,
    );
  }
  if (
    transition.to !== undefined &&
    (typeof transition.to !== "string" || !(transition.to in states))
  ) {
    throw new Error(
      `Invalid transition target "${String(transition.to)}" at ${location}: state does not exist`,
    );
  }
}

function isInvokeEndpointTarget(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  if (
    (value.kind === "read" || value.kind === "write") &&
    typeof value.run === "function"
  ) {
    return true;
  }
  if (
    (value.kind === "bound-read" || value.kind === "bound-write") &&
    isPlainObject(value.endpoint) &&
    typeof value.endpoint.run === "function" &&
    typeof value.select === "function"
  ) {
    return true;
  }
  return false;
}

export function validateDefinition<
  Ctx extends Record<string, unknown>,
  States extends Record<string, StateConfig<Ctx, string, Props, Stores, Events>>,
  Props,
  Stores,
  Events extends EventsSchemaMap = EventsSchemaMap,
>(def: MachineDefinition<Ctx, States, Props, Stores, Events>): void {
  if (!isPlainObject(def.states)) {
    throw new Error("Machine definition requires a states object");
  }
  if (typeof def.initial !== "string" || !(def.initial in def.states)) {
    throw new Error(
      `Invalid initial state "${String(def.initial)}": state does not exist in states`,
    );
  }

  let declaredEvents: Record<string, unknown> = {};
  if (def.events !== undefined) {
    if (!isPlainObject(def.events)) {
      throw new Error("Machine definition events must be a plain object");
    }
    for (const [eventName, schema] of Object.entries(def.events)) {
      if (schema !== null && !isStandardSchema(schema)) {
        throw new Error(
          `Invalid event schema for "${eventName}": expected a Standard Schema or null`,
        );
      }
    }
    declaredEvents = def.events;
  }

  for (const [stateName, stateDef] of Object.entries(def.states)) {
    if (!isPlainObject(stateDef)) {
      throw new Error(`State "${stateName}" must be a plain object`);
    }

    if (stateDef.on !== undefined) {
      if (!isPlainObject(stateDef.on)) {
        throw new Error(`State "${stateName}.on" must be a plain object`);
      }
      for (const [eventName, transition] of Object.entries(stateDef.on)) {
        if (!(eventName in declaredEvents)) {
          throw new Error(
            `Undeclared event "${eventName}" at states.${stateName}.on.${eventName}: declare it in events (POLYPH411)`,
          );
        }
        validateTransition(
          transition,
          def.states,
          `states.${stateName}.on.${eventName}`,
        );
      }
    }

    if (stateDef.invoke !== undefined) {
      if (!isPlainObject(stateDef.invoke)) {
        throw new Error(`State "${stateName}.invoke" must be a plain object`);
      }
      if (
        typeof stateDef.invoke.run !== "function" &&
        !isInvokeEndpointTarget(stateDef.invoke.run)
      ) {
        throw new Error(
          `State "${stateName}.invoke.run" must be a function or endpoint`,
        );
      }
      if (!stateDef.invoke.onError) {
        throw new Error(
          `State "${stateName}.invoke" is missing required "onError" transition (POLYPH410)`,
        );
      }
      if (!stateDef.invoke.onDone) {
        throw new Error(
          `State "${stateName}.invoke" is missing required "onDone" transition`,
        );
      }
      validateTransition(
        stateDef.invoke.onDone,
        def.states,
        `states.${stateName}.invoke.onDone`,
      );
      validateTransition(
        stateDef.invoke.onError,
        def.states,
        `states.${stateName}.invoke.onError`,
      );
    }

    if (stateDef.after !== undefined) {
      if (!isPlainObject(stateDef.after)) {
        throw new Error(`State "${stateName}.after" must be a plain object`);
      }
      for (const [delayKey, transition] of Object.entries(stateDef.after)) {
        const delay = Number(delayKey);
        if (!Number.isFinite(delay) || delay < 0) {
          throw new Error(
            `Invalid after delay "${delayKey}" in state "${stateName}": expected non-negative number`,
          );
        }
        validateTransition(
          transition,
          def.states,
          `states.${stateName}.after.${delayKey}`,
        );
      }
    }
  }
}
