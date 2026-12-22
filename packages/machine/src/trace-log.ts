export type TraceEvent<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  StateName extends string = string,
> =
  | {
      readonly type: "init";
      readonly state: StateName;
      readonly ctx: Ctx;
      readonly timestamp: number;
    }
  | {
      readonly type: "transition";
      readonly from: StateName;
      readonly to: StateName;
      readonly event: string;
      readonly payload?: unknown;
      readonly ctx: Ctx;
      readonly timestamp: number;
    }
  | {
      readonly type: "blocked";
      readonly state: StateName;
      readonly event: string;
      readonly payload?: unknown;
      readonly reason: "guard";
      readonly timestamp: number;
    }
  | {
      readonly type: "ignored";
      readonly state: StateName;
      readonly event: string;
      readonly payload?: unknown;
      readonly reason: "no-transition" | "stopped";
      readonly timestamp: number;
    };

export interface TraceLogOptions<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  StateName extends string = string,
> {
  readonly maxLength?: number | undefined;
  readonly clock?: (() => number) | undefined;
  readonly onTrace?: ((event: TraceEvent<Ctx, StateName>) => void) | undefined;
}

export class TraceLog<
  Ctx extends Record<string, unknown> = Record<string, unknown>,
  StateName extends string = string,
> {
  private readonly buffer: Array<TraceEvent<Ctx, StateName>> = [];
  private readonly maxLength: number;
  private readonly clock: () => number;
  private readonly onTrace:
    | ((event: TraceEvent<Ctx, StateName>) => void)
    | undefined;

  constructor(options: TraceLogOptions<Ctx, StateName> = {}) {
    this.maxLength = options.maxLength ?? 500;
    this.clock = options.clock ?? Date.now;
    this.onTrace = options.onTrace;
  }

  record(event: TraceEvent<Ctx, StateName>): void {
    this.buffer.push(event);
    if (this.buffer.length > this.maxLength) {
      this.buffer.shift();
    }
    this.onTrace?.(event);
  }

  recordInit(state: StateName, ctx: Ctx): void {
    this.record({
      type: "init",
      state,
      ctx,
      timestamp: this.clock(),
    });
  }

  recordTransition(
    from: StateName,
    to: StateName,
    event: string,
    payload: unknown,
    ctx: Ctx,
  ): void {
    this.record({
      type: "transition",
      from,
      to,
      event,
      payload,
      ctx,
      timestamp: this.clock(),
    });
  }

  recordBlocked(state: StateName, event: string, payload?: unknown): void {
    this.record({
      type: "blocked",
      state,
      event,
      payload,
      reason: "guard",
      timestamp: this.clock(),
    });
  }

  recordIgnored(
    state: StateName,
    event: string,
    payload: unknown,
    reason: "no-transition" | "stopped",
  ): void {
    this.record({
      type: "ignored",
      state,
      event,
      payload,
      reason,
      timestamp: this.clock(),
    });
  }

  entries(): ReadonlyArray<TraceEvent<Ctx, StateName>> {
    return this.buffer.slice();
  }
}
