import type { EventsSchemaMap } from "polyph";
import { createPrng } from "./fuzzer";
import type {
  DeclaredMachine,
  DeclaredTransition,
  MachineCoverage,
} from "./machine-coverage";
import { generatePayloadFromSchema } from "./payload-generator";

const PAYLOAD_SEED = 1;

export interface ExampleSuggestion {
  readonly file: string;
  readonly component: string;
  readonly covers: string;
  /** An entry for `examples`. Mock values and expectations need completing. */
  readonly code: string;
}

export interface SuggestExamplesInput {
  readonly machine: DeclaredMachine;
  readonly coverage: MachineCoverage;
  readonly events: EventsSchemaMap;
  /** Props of an existing example, reused in the suggestions. */
  readonly props?: unknown;
}

/** Drafts an example for each transition that no example goes through. */
export function suggestExamples({
  machine,
  coverage,
  events,
  props,
}: SuggestExamplesInput): ExampleSuggestion[] {
  return coverage.missingTransitions.flatMap((transition) => {
    const path = findPath(machine, transition);
    // Examples do not wait for timers, so they cannot show these.
    if (!path || path.some(({ kind }) => kind === "after")) return [];
    const mocks = planMocks(machine, path);
    if (!mocks) return [];
    return [
      {
        file: coverage.file,
        component: coverage.component,
        covers: describeTransition(transition),
        code: formatExample(path, mocks, events, props),
      },
    ];
  });
}

export function describeTransition({
  from,
  kind,
  trigger,
  to,
}: DeclaredTransition): string {
  const label = kind === "after" ? `after ${trigger} ms` : trigger;
  return `${from} -${label}-> ${to ?? from}`;
}

/** The shortest way to go through `last`, starting at the initial state. */
function findPath(
  { initial, transitions }: DeclaredMachine,
  last: DeclaredTransition,
): DeclaredTransition[] | undefined {
  if (initial === undefined) return undefined;
  const paths = new Map<string, DeclaredTransition[]>([[initial, []]]);
  for (const [state, path] of paths) {
    if (state === last.from) return [...path, last];
    for (const transition of transitions) {
      const { from, to } = transition;
      if (from === state && to !== undefined && !paths.has(to)) {
        paths.set(to, [...path, transition]);
      }
    }
  }
  return undefined;
}

/**
 * The mocks that lead through `path`. A mock always answers the same way, so
 * there are none if an endpoint would have to answer in two ways.
 */
function planMocks(
  { invokes }: DeclaredMachine,
  path: ReadonlyArray<DeclaredTransition>,
): string[] | undefined {
  const mocksByEndpoint = new Map<string, string>();
  const last = path[path.length - 1]!;
  const outcomes = [
    ...path.map(({ from, kind }) => ({ state: from, kind })),
    { state: last.to ?? last.from, kind: "pending" },
  ];
  for (const { state, kind } of outcomes) {
    const endpoint = invokes[state];
    if (!endpoint) continue;
    const mock = formatMock(endpoint, kind);
    if ((mocksByEndpoint.get(endpoint) ?? mock) !== mock) return undefined;
    mocksByEndpoint.set(endpoint, mock);
  }
  return Array.from(mocksByEndpoint.values());
}

function formatMock(endpoint: string, outcome: string): string {
  if (outcome === "done") return `mock(${endpoint}, /* value */)`;
  if (outcome === "error") return `mock.error(${endpoint}, "Request failed")`;
  return `mock.pending(${endpoint})`;
}

function formatExample(
  path: ReadonlyArray<DeclaredTransition>,
  mocks: ReadonlyArray<string>,
  events: EventsSchemaMap,
  props: unknown,
): string {
  const last = path[path.length - 1]!;
  const finalState = last.to ?? last.from;
  const steps = path
    .filter(({ kind }) => kind === "event")
    .map(({ trigger }) => formatStep(trigger, events));

  return [
    "{",
    `  name: ${JSON.stringify(`${last.from}: ${last.trigger}`)},`,
    ...(props === undefined ? [] : [`  props: ${JSON.stringify(props)},`]),
    ...formatList("mocks", mocks),
    ...formatList("steps", steps),
    `  expect: { state: ${JSON.stringify(finalState)} },`,
    "},",
  ].join("\n");
}

function formatStep(event: string, events: EventsSchemaMap): string {
  const schema = events[event];
  const generated = schema
    ? generatePayloadFromSchema(schema, createPrng(PAYLOAD_SEED))
    : undefined;
  if (!generated) return `{ send: ${JSON.stringify(event)} }`;
  const payload = generated.ok
    ? JSON.stringify(generated.payload)
    : "/* value */";
  return `{ send: ${JSON.stringify(event)}, payload: ${payload} }`;
}

function formatList(name: string, items: ReadonlyArray<string>): string[] {
  return items.length === 0 ? [] : [`  ${name}: [${items.join(", ")}],`];
}
