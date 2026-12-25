import { createSignal } from "solid-js";
import type { EventsSchemaMap, InferEventOutput } from "@polyph/machine";
import type {
  BoundWriteEndpoint,
  QueryCachePort,
  WriteEndpoint,
} from "@polyph/query";
import { adaptStandardSchema } from "@polyph/schema";
import { scheduleUpdate } from "../mount/scheduler";

export type TaskKey = string | number;

/**
 * A request started by an event of the same name. Tasks run beside the current
 * state and beside each other, one at a time per key.
 */
export interface TaskConfig<Props = any, Ctx = any, EventPayload = any> {
  readonly run:
    | WriteEndpoint<undefined, undefined, any>
    | BoundWriteEndpoint<any, any, any, Props, Ctx, EventPayload>;
  /** What the request is about, such as a row id. Without it, all share one key. */
  readonly key?: (payload: EventPayload) => TaskKey;
}

/** Status of a task, for one key or, without a key, for all of them. */
export interface TaskStatus {
  readonly pending: (key?: TaskKey) => boolean;
  /** The last failure, until the task runs again for the same key. */
  readonly error: (key?: TaskKey) => Error | undefined;
}

export interface TaskSnapshot {
  readonly pending: ReadonlyArray<string>;
  readonly errors: Readonly<Record<string, string>>;
}

export type TasksMap<
  Events extends EventsSchemaMap,
  TaskName extends string,
  Props,
  Ctx,
> = {
  readonly [K in TaskName]: K extends keyof Events
    ? TaskConfig<Props, Ctx, InferEventOutput<Events[K]>>
    : never;
};

type Run = { readonly status: "pending" } | { readonly status: "failed"; readonly error: Error };

const SHARED_KEY = "";

/** Runs a component's `tasks` and tracks the status of each. */
export class TaskRunner {
  private readonly runsByTask = new Map<string, TaskRuns>();

  constructor(
    private readonly tasks: Readonly<Record<string, TaskConfig>>,
    private readonly events: EventsSchemaMap,
    private readonly getSource: () => {
      readonly props: unknown;
      readonly ctx: unknown;
    },
    private readonly getCache: () => QueryCachePort,
    isDisposed: () => boolean,
  ) {
    for (const name of Object.keys(tasks)) {
      if (!(name in events)) {
        throw new Error(
          `Task "${name}" has no event: declare "${name}" in events (POLYPH411)`,
        );
      }
      this.runsByTask.set(name, new TaskRuns(isDisposed));
    }
  }

  has(event: string): boolean {
    return this.runsByTask.has(event);
  }

  can(event: string, payload: unknown): boolean {
    const key = this.getKey(event, this.parsePayload(event, payload));
    return !this.view[event]!.pending(key);
  }

  /** Starts the task, unless one with the same key is still running. */
  start(event: string, rawPayload: unknown): boolean {
    const payload = this.parsePayload(event, rawPayload);
    const key = this.getKey(event, payload);
    const runs = this.runsByTask.get(event)!;
    if (runs.isPending(key)) return false;
    runs.track(key, this.request(event, payload));
    return true;
  }

  readonly view: Readonly<Record<string, TaskStatus>> = new Proxy(
    {},
    {
      get: (_target, name) =>
        typeof name === "string" ? this.runsByTask.get(name)?.status : undefined,
    },
  );

  snapshot(): Record<string, TaskSnapshot> {
    return Object.fromEntries(
      Array.from(this.runsByTask, ([name, runs]) => [name, runs.snapshot()]),
    );
  }

  private async request(event: string, payload: unknown): Promise<unknown> {
    const { run } = this.tasks[event]!;
    const options = { cache: this.getCache() };
    if (run.kind === "write") return run.run(undefined, options);
    const args = run.select({ ...this.getSource(), event: payload } as never);
    return run.endpoint.run(args, options);
  }

  private getKey(event: string, payload: unknown): string {
    return String(this.tasks[event]!.key?.(payload) ?? SHARED_KEY);
  }

  private parsePayload(event: string, payload: unknown): unknown {
    const schema = this.events[event];
    return schema ? adaptStandardSchema(schema).parse(payload) : undefined;
  }
}

/** The latest run of one task for each key. */
class TaskRuns {
  private runs: ReadonlyMap<string, Run> = new Map();
  private readonly shown = createSignal<ReadonlyMap<string, Run>>(this.runs);

  constructor(private readonly isDisposed: () => boolean) {}

  readonly status: TaskStatus = {
    pending: (key) =>
      this.select(key).some(({ status }) => status === "pending"),
    error: (key) => {
      for (const run of this.select(key)) {
        if (run.status === "failed") return run.error;
      }
      return undefined;
    },
  };

  isPending(key: string): boolean {
    return this.runs.get(key)?.status === "pending";
  }

  track(key: string, request: Promise<unknown>): void {
    this.set(key, { status: "pending" });
    request.then(
      () => this.set(key, undefined),
      (reason: unknown) =>
        this.set(key, {
          status: "failed",
          error: reason instanceof Error ? reason : new Error(String(reason)),
        }),
    );
  }

  snapshot(): TaskSnapshot {
    const pending: string[] = [];
    const errors: Record<string, string> = {};
    for (const [key, run] of this.runs) {
      if (run.status === "pending") pending.push(key);
      else errors[key] = run.error.message;
    }
    return { pending, errors };
  }

  private select(key: TaskKey | undefined): Run[] {
    const runs = this.shown[0]();
    if (key === undefined) return Array.from(runs.values());
    const run = runs.get(String(key));
    return run ? [run] : [];
  }

  private set(key: string, run: Run | undefined): void {
    if (this.isDisposed()) return;
    const runs = new Map(this.runs);
    if (run) runs.set(key, run);
    else runs.delete(key);
    this.runs = runs;
    scheduleUpdate(() => this.shown[1](runs));
  }
}
