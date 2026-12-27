import { createMemo, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import type {
  EventPayloadSchema,
  EventsSchemaMap,
  InferEventInput,
} from "@polyph/machine";
import {
  adaptStandardSchema,
  coerceStringRecord,
  type AnyStandardSchema,
  type SchemaAst,
} from "@polyph/schema";
import { createAfterPress } from "./pointer-press";

type FieldValue = string | number | boolean | null | undefined;

/** What a field holds while it is edited: text, or a checkbox state. */
type Draft<Value> = [Value] extends [boolean | null | undefined]
  ? boolean
  : [Value] extends [FieldValue]
    ? string
    : Value;

export type FormValues<Input> = {
  readonly [K in keyof Input]-?: Draft<Input[K]>;
};

export interface FormConfig<
  Events extends EventsSchemaMap,
  EventName extends keyof Events & string,
  Props,
  StateName extends string,
> {
  /** The event to send with the parsed values. Its schema defines the fields. */
  readonly submit: EventName;
  /** Starting values. The rest start empty, or at their schema default. */
  readonly initial?:
    | Partial<InferEventInput<Events[EventName]>>
    | ((props: Props) => Partial<InferEventInput<Events[EventName]>>);
  /** Clears the form each time the component enters this state. */
  readonly resetOn?: StateName;
}

export type AnyFormConfig = FormConfig<EventsSchemaMap, string, any, string>;

export interface TextFieldProps {
  readonly value: string;
  readonly onInput: (event: { readonly currentTarget: { value: string } }) => void;
}

export interface CheckboxProps {
  readonly checked: boolean;
  readonly onChange: (event: {
    readonly currentTarget: { checked: boolean };
  }) => void;
}

export type FieldProps<Value> = {
  readonly name: string;
  readonly onBlur: () => void;
  readonly "aria-invalid": "true" | undefined;
  readonly "aria-describedby": string | undefined;
} & ([Value] extends [boolean] ? CheckboxProps : TextFieldProps);

export interface ErrorProps {
  readonly id: string;
  readonly role: "alert";
  readonly "aria-label": string | undefined;
  readonly hidden: boolean;
  readonly textContent: string;
}

type EditableField<Values> = {
  [K in keyof Values]: Values[K] extends string | boolean ? K : never;
}[keyof Values] &
  string;

export interface FormView<Values> {
  /** Spread on `<form>`. Submitting validates, then sends the event. */
  readonly props: {
    readonly noValidate: true;
    readonly onSubmit: (event: SubmitEvent) => void;
  };
  /** Spread on `<input>`, `<textarea>` or `<select>`. It does not add a label. */
  readonly field: <K extends EditableField<Values>>(
    name: K,
  ) => FieldProps<Values[K]>;
  /** The field's message, once it was edited and left, or submitted. */
  readonly error: (name: keyof Values & string) => string | undefined;
  /** Spread on an element to show the field's message there. */
  readonly errorProps: (name: keyof Values & string) => ErrorProps;
  readonly values: Values;
  readonly isDirty: boolean;
  /** Sets a field that is not a plain input, such as a list. */
  readonly set: <K extends keyof Values & string>(
    name: K,
    value: Values[K],
  ) => void;
  readonly reset: () => void;
}

export interface FormSnapshot {
  readonly values: Record<string, unknown>;
  readonly errors: Readonly<Record<string, string>>;
  readonly isDirty: boolean;
}

type FieldValues = Record<string, unknown>;

let formCounter = 0;

/** Holds what the user typed until it satisfies the event's schema. */
export class FormController {
  private readonly id = `form-${(formCounter += 1)}`;
  private readonly fields: Readonly<Record<string, SchemaAst>>;
  private readonly initialValues: FieldValues;
  readonly values: FieldValues;
  readonly setValues: (values: FieldValues) => void;
  private readonly revealed = createSignal<ReadonlySet<string>>(new Set());
  private readonly errors: () => Readonly<Record<string, string>>;
  private readonly afterPress = createAfterPress();

  constructor(
    private readonly eventName: string,
    private readonly schema: AnyStandardSchema,
    initial: FieldValues,
    private readonly submit: (values: unknown) => void,
  ) {
    this.fields = getObjectFields(schema) ?? {};
    this.initialValues = createDraft(this.fields, initial);
    const [values, setValues] = createStore<FieldValues>({
      ...this.initialValues,
    });
    this.values = values;
    this.setValues = setValues;
    this.errors = createMemo(() => this.validate().errors);
  }

  static create(
    { submit, initial }: AnyFormConfig,
    events: EventsSchemaMap,
    props: unknown,
    send: (event: string, payload: unknown) => void,
  ): FormController {
    const schema: EventPayloadSchema | undefined = events[submit];
    if (!schema) {
      throw new Error(
        `form.submit is "${submit}", but events.${submit} has no payload schema to take the fields from.`,
      );
    }
    const initialValues = (
      typeof initial === "function" ? initial(props) : (initial ?? {})
    ) as FieldValues;
    return new FormController(submit, schema, initialValues, (values) =>
      send(submit, values),
    );
  }

  reset(): void {
    this.setValues(this.initialValues);
    this.revealed[1](new Set<string>());
  }

  snapshot(): FormSnapshot {
    const errors = Object.fromEntries(
      Object.entries(this.errors()).filter(([name]) =>
        this.revealed[0]().has(name),
      ),
    );
    return { values: { ...this.values }, errors, isDirty: this.isDirty() };
  }

  isDirty(): boolean {
    return Object.keys({ ...this.initialValues, ...this.values }).some(
      (name) => this.values[name] !== this.initialValues[name],
    );
  }

  getFieldProps(name: string): object {
    const value = this.values[name];
    const error = this.getError(name);
    return {
      name,
      ...(typeof value === "boolean"
        ? {
            checked: value,
            onChange: (event: { currentTarget: { checked: boolean } }) =>
              this.setValues({ [name]: event.currentTarget.checked }),
          }
        : {
            value: value ?? "",
            onInput: (event: { currentTarget: { value: string } }) =>
              this.setValues({ [name]: event.currentTarget.value }),
          }),
      onBlur: () => this.afterPress(() => this.revealIfEdited(name)),
      "aria-invalid": error === undefined ? undefined : "true",
      "aria-describedby": error === undefined ? undefined : this.getErrorId(name),
    };
  }

  getErrorId(name: string): string {
    return `${this.id}-${name}-error`;
  }

  getError(name: string): string | undefined {
    return this.revealed[0]().has(name) ? this.errors()[name] : undefined;
  }

  private revealIfEdited(name: string): void {
    if (this.values[name] !== this.initialValues[name]) this.reveal([name]);
  }

  private reveal(names: ReadonlyArray<string>): void {
    this.revealed[1]((revealed) => new Set([...revealed, ...names]));
  }

  handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    const { errors, payload } = this.validate();
    const invalidNames = Object.keys(errors);
    this.reveal([...Object.keys(this.fields), ...invalidNames]);
    if (invalidNames.length === 0) {
      this.submit(payload);
      return;
    }
    focusFirstField(event.currentTarget as HTMLFormElement, invalidNames);
  }

  private validate(): {
    readonly payload: unknown;
    readonly errors: Record<string, string>;
  } {
    const payload = this.toPayload();
    const result = adaptStandardSchema(this.schema).safeParse(payload);
    const errors: Record<string, string> = {};
    if (!result.success) {
      for (const { message, path } of result.issues) {
        const name = String(getPathKey(path?.[0]) ?? this.eventName);
        const isEmpty = this.values[name] === "";
        errors[name] ??=
          isEmpty && message.startsWith("Expected") ? "Required" : message;
      }
    }
    return { payload, errors };
  }

  /** Turns the text of number and boolean fields into values for the schema. */
  private toPayload(): Record<string, unknown> {
    const text: Record<string, string> = {};
    const other: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(this.values)) {
      const kind = this.fields[name]?.kind;
      if (value === "" && kind === "nullable") other[name] = null;
      else if (value === "" && (kind === "optional" || kind === "default")) {
        other[name] = undefined;
      } else if (typeof value === "string") text[name] = value;
      else other[name] = value;
    }
    return { ...coerceStringRecord(this.schema, text), ...other };
  }
}

/** The part of a form that `view` uses. */
export function createFormView(form: FormController): FormView<any> {
  return {
    props: { noValidate: true, onSubmit: (event) => form.handleSubmit(event) },
    field: (name: string) => form.getFieldProps(name) as FieldProps<any>,
    error: (name) => form.getError(name),
    errorProps: (name) => {
      const error = form.getError(name);
      return {
        id: form.getErrorId(name),
        role: "alert",
        "aria-label": error,
        hidden: error === undefined,
        textContent: error ?? "",
      };
    },
    values: form.values,
    get isDirty() {
      return form.isDirty();
    },
    set: (name, value) => form.setValues({ [name]: value }),
    reset: () => form.reset(),
  };
}

function getPathKey(
  segment: PropertyKey | { readonly key: PropertyKey } | undefined,
): PropertyKey | undefined {
  return typeof segment === "object" ? segment.key : segment;
}

function focusFirstField(
  form: HTMLFormElement,
  names: ReadonlyArray<string>,
): void {
  for (const element of Array.from(form.elements)) {
    const name = element.getAttribute("name");
    if (name !== null && names.includes(name)) {
      (element as HTMLElement).focus();
      return;
    }
  }
}

function getObjectFields(
  schema: AnyStandardSchema,
): Readonly<Record<string, SchemaAst>> | undefined {
  const { ast } = schema as { readonly ast?: SchemaAst };
  return ast?.kind === "object" ? ast.shape : undefined;
}

function createDraft(
  fields: Readonly<Record<string, SchemaAst>>,
  initial: FieldValues,
): FieldValues {
  const draft: FieldValues = {};
  for (const [name, ast] of Object.entries(fields)) {
    draft[name] = getEmptyValue(ast);
  }
  for (const [name, value] of Object.entries(initial)) {
    if (value === undefined) continue;
    draft[name] =
      typeof value === "number" ? String(value) : value === null ? "" : value;
  }
  return draft;
}

function getEmptyValue(ast: SchemaAst): unknown {
  switch (ast.kind) {
    case "boolean":
      return false;
    case "array":
      return [];
    case "literal":
      return typeof ast.value === "boolean" ? false : String(ast.value ?? "");
    case "optional":
    case "nullable":
      return getEmptyValue(ast.inner);
    case "default":
      return typeof ast.defaultValue === "number"
        ? String(ast.defaultValue)
        : ast.defaultValue;
    default:
      return "";
  }
}
