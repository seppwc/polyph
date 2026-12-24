import * as path from "node:path";

const POLYPH_SUFFIX = ".polyph.tsx";
const TSX_SUFFIX = ".tsx";
const TS_SUFFIX = ".ts";
const VALID_IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export interface ParsedComponentTarget {
  readonly componentName: string;
  readonly relativeFilePath: string;
}

export class InvalidComponentNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidComponentNameError";
  }
}

function stripExtension(baseName: string): string {
  if (baseName.endsWith(POLYPH_SUFFIX)) {
    return baseName.slice(0, -POLYPH_SUFFIX.length);
  }
  if (baseName.endsWith(TSX_SUFFIX)) {
    return baseName.slice(0, -TSX_SUFFIX.length);
  }
  if (baseName.endsWith(TS_SUFFIX)) {
    return baseName.slice(0, -TS_SUFFIX.length);
  }
  return baseName;
}

export function toPascalCase(rawName: string): string {
  const parts = rawName
    .trim()
    .split(/[-_\s]+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return "";
  }
  return parts
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join("");
}

export function parseComponentTarget(
  input: string,
  dirOption?: string,
): ParsedComponentTarget {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new InvalidComponentNameError("Component name must not be empty.");
  }

  const parsedDir = path.dirname(trimmed);
  const rawBase = stripExtension(path.basename(trimmed));
  const componentName = toPascalCase(rawBase);

  if (!componentName || !VALID_IDENTIFIER_RE.test(componentName)) {
    throw new InvalidComponentNameError(
      `Invalid component name "${rawBase}". Expected a valid identifier such as "TodoCard".`,
    );
  }

  const fileName = `${componentName}${POLYPH_SUFFIX}`;
  const targetDir =
    dirOption && dirOption.trim().length > 0
      ? parsedDir !== "."
        ? path.join(dirOption.trim(), parsedDir)
        : dirOption.trim()
      : parsedDir;

  const relativeFilePath =
    targetDir === "." ? fileName : path.join(targetDir, fileName);

  return {
    componentName,
    relativeFilePath,
  };
}

export function buildComponentScaffold(componentName: string): string {
  return `import { component, t } from "polyph";

export const ${componentName} = component("${componentName}", {
  props: {
    label: t.default(t.string(), "${componentName}"),
    onAction: t.event(t.object({ count: t.int() })),
  },
  events: {
    activate: null,
    increment: null,
    reset: null,
  },
  initial: "idle",
  ctx: { count: 0 },
  states: {
    idle: {
      on: {
        activate: {
          to: "active",
          assign: (ctx) => ({ count: ctx.count + 1 }),
        },
      },
    },
    active: {
      on: {
        increment: {
          assign: (ctx) => ({ count: ctx.count + 1 }),
        },
        reset: {
          to: "idle",
          assign: () => ({ count: 0 }),
        },
      },
    },
  },
  view: ({ props, ctx, send, emit }) => (
    <section>
      <h2>{props.label}</h2>
      <p>Count: {ctx.count}</p>
      <button onClick={() => send("activate")}>Activate</button>
      <button onClick={() => emit("onAction", { count: ctx.count })}>
        Submit
      </button>
    </section>
  ),
  examples: [
    {
      name: "renders initial idle state",
      expect: {
        state: "idle",
        ctx: { count: 0 },
        a11y: [{ role: "heading", name: "${componentName}", level: 2 }],
      },
    },
    {
      name: "activates and emits onAction",
      steps: [
        { click: { role: "button", name: "Activate" } },
        { click: { role: "button", name: "Submit" } },
      ],
      expect: {
        state: "active",
        ctx: { count: 1 },
        emitted: [{ event: "onAction", payload: { count: 1 } }],
      },
    },
  ],
});
`;
}
