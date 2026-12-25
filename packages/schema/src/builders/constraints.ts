import type { StandardSchemaV1 } from "../standard-schema/spec";

interface CustomMessage {
  /** Replaces the default message of every constraint. */
  readonly message?: string;
}

export interface StringConstraints extends CustomMessage {
  readonly min?: number;
  readonly max?: number;
  readonly pattern?: RegExp;
}

export interface NumberConstraints extends CustomMessage {
  readonly min?: number;
  readonly max?: number;
}

export interface ArrayConstraints extends CustomMessage {
  readonly min?: number;
  readonly max?: number;
}

type Issues = StandardSchemaV1.Issue[];

export function checkString(
  value: string,
  { min, max, pattern, message }: StringConstraints,
): Issues {
  if (min !== undefined && value.length < min) {
    return issue(
      message ?? (value === "" ? "Required" : `Must be at least ${characters(min)}`),
    );
  }
  if (max !== undefined && value.length > max) {
    return issue(message ?? `Must be at most ${characters(max)}`);
  }
  if (pattern && value.search(pattern) === -1) {
    return issue(message ?? "Invalid format");
  }
  return [];
}

export function checkNumber(
  value: number,
  { min, max, message }: NumberConstraints,
): Issues {
  if (min !== undefined && value < min) {
    return issue(message ?? `Must be at least ${min}`);
  }
  if (max !== undefined && value > max) {
    return issue(message ?? `Must be at most ${max}`);
  }
  return [];
}

export function checkLength(
  length: number,
  { min, max, message }: ArrayConstraints,
): Issues {
  if (min !== undefined && length < min) {
    return issue(message ?? `Must have at least ${items(min)}`);
  }
  if (max !== undefined && length > max) {
    return issue(message ?? `Must have at most ${items(max)}`);
  }
  return [];
}

function issue(message: string): Issues {
  return [{ message }];
}

function characters(count: number): string {
  return `${count} character${count === 1 ? "" : "s"}`;
}

function items(count: number): string {
  return `${count} item${count === 1 ? "" : "s"}`;
}
