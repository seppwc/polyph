import type { AppSnapshot, AppTraceEvent } from "polyph";

/** A transition as the source declares it. */
export interface DeclaredTransition {
  readonly from: string;
  readonly trigger: string;
  readonly kind: "event" | "after" | "done" | "error";
  readonly to?: string;
}

/** The parts of a component's machine that can be read without running it. */
export interface DeclaredMachine {
  readonly name: string;
  readonly initial?: string;
  readonly states: ReadonlyArray<string>;
  readonly transitions: ReadonlyArray<DeclaredTransition>;
  /** Endpoint each state runs through `invoke`. */
  readonly invokes: Readonly<Record<string, string>>;
}

export interface MachineCoverage {
  readonly file: string;
  readonly component: string;
  readonly stateCount: number;
  readonly transitionCount: number;
  readonly missingStates: ReadonlyArray<string>;
  readonly missingTransitions: ReadonlyArray<DeclaredTransition>;
}

/** Collects which states and transitions a component's examples went through. */
export class MachineCoverageTracker {
  private readonly states = new Set<string>();
  private readonly transitions = new Set<string>();

  constructor(private readonly machine: DeclaredMachine) {}

  record(snapshot: AppSnapshot, log: ReadonlyArray<AppTraceEvent>): void {
    const { name } = this.machine;
    for (const { component, state } of snapshot.components) {
      if (component === name && state !== null) this.states.add(state);
    }
    for (const event of log) {
      if (event.type !== "transition" || event.component !== name) continue;
      this.states.add(event.from).add(event.to);
      this.transitions.add(`${event.from} ${event.event}`);
    }
  }

  evaluate(file: string): MachineCoverage {
    const { name, states, transitions } = this.machine;
    return {
      file,
      component: name,
      stateCount: states.length,
      transitionCount: transitions.length,
      missingStates: states.filter((state) => !this.states.has(state)),
      missingTransitions: transitions.filter(
        (transition) =>
          !this.transitions.has(
            `${transition.from} ${getTracedEvent(transition)}`,
          ),
      ),
    };
  }
}

/** The event name that the machine's trace records for a transition. */
function getTracedEvent({ kind, trigger }: DeclaredTransition): string {
  switch (kind) {
    case "event":
      return trigger;
    case "after":
      return `after:${trigger}`;
    case "done":
      return "invoke.done";
    case "error":
      return "invoke.error";
  }
}
