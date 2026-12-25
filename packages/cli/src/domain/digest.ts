import type { StaticComponentMetadata } from "@polyph/compiler";
import { CONCEPT_EXAMPLES, type ConceptExample } from "./authoring-guide";
import { describeTransition } from "./example-suggester";

export const CHARS_PER_TOKEN_ESTIMATE = 4;
const MAX_SCHEMA_TEXT_LENGTH = 120;

export interface PackageApiDigest {
  readonly name: string;
  readonly version: string;
  readonly exports: ReadonlyArray<string>;
  readonly source: "installed" | "declared";
}

export interface PrimitiveDigest {
  readonly name: string;
  readonly signature: string;
  readonly description: string;
}

export interface AppApiDigest {
  readonly name: string;
  readonly kind: "read" | "write";
  readonly args?: string;
  readonly returns?: string;
  readonly hasOptimistic?: boolean;
  readonly file: string;
}

export interface AppRouteDigest {
  readonly name: string;
  readonly pattern: string;
  readonly hasGuard: boolean;
  readonly params?: string;
  readonly search?: string;
  readonly children?: ReadonlyArray<string>;
  readonly file: string;
}

export type AppComponentDigest = StaticComponentMetadata;

export interface AppSchemaDigest {
  readonly name: string;
  readonly source: string;
  readonly file: string;
}

export interface AppStoreDigest {
  readonly name: string;
  readonly states: ReadonlyArray<string>;
  readonly file: string;
}

export interface PolyphDigest {
  readonly rootDir: string;
  readonly packages: ReadonlyArray<PackageApiDigest>;
  readonly primitives: ReadonlyArray<PrimitiveDigest>;
  readonly concepts: ReadonlyArray<ConceptExample>;
  readonly app: {
    readonly schemas: ReadonlyArray<AppSchemaDigest>;
    readonly stores: ReadonlyArray<AppStoreDigest>;
    readonly api: ReadonlyArray<AppApiDigest>;
    readonly routes: ReadonlyArray<AppRouteDigest>;
    readonly components: ReadonlyArray<AppComponentDigest>;
  };
}

export const POLYPH_UI_PRIMITIVES: ReadonlyArray<PrimitiveDigest> = [
  {
    name: "Each",
    signature:
      "<Each items={T[]} key={(item, index) => EachKey}>{(item, index) => JSX.Element}</Each>",
    description: "Keyed list reconciliation (key prop required, POLYPH610).",
  },
  {
    name: "Boundary",
    signature:
      "<Boundary fallback={JSX.Element | ((err: Error, reset: () => void) => JSX.Element)} loading={JSX.Element?}>{children}</Boundary>",
    description: "Error and async loading boundary for child trees.",
  },
  {
    name: "Scope",
    signature: "<Scope stores={{ alias: StoreInstance }}>{children}</Scope>",
    description: "Override store instances for a component subtree.",
  },
  {
    name: "Router",
    signature: "<Router router={RouterInstance} fallback={JSX.Element?} />",
    description: "Mount a router instance and render matched routes.",
  },
  {
    name: "Outlet",
    signature: "<Outlet fallback={JSX.Element?} />",
    description: "Render the active child route inside a layout route.",
  },
  {
    name: "Link",
    signature: "<Link to={RouteRef} replace={boolean?}>{children}</Link>",
    description:
      "Typed navigation link accepting a RouteRef from appRoutes.foo(opts).",
  },
];

function compactInlineText(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_SCHEMA_TEXT_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_SCHEMA_TEXT_LENGTH - 3)}...`;
}

export class DigestFormatter {
  estimateTokens(text: string): number {
    return Math.ceil(text.length / CHARS_PER_TOKEN_ESTIMATE);
  }

  formatJson(digest: PolyphDigest): string {
    return JSON.stringify(digest, null, 2);
  }

  formatMarkdown(digest: PolyphDigest): string {
    const lines: string[] = [];

    lines.push("# Polyph API Digest");
    lines.push("");
    lines.push("## Installed Packages");
    if (digest.packages.length === 0) {
      lines.push("_No polyph or @polyph/* packages found._");
    } else {
      for (const pkg of digest.packages) {
        const exportList =
          pkg.exports.length > 0 ? pkg.exports.join(", ") : "(no exports)";
        const tag = pkg.source === "declared" ? " (declared)" : "";
        lines.push(`- \`${pkg.name}@${pkg.version}\`${tag}: ${exportList}`);
      }
    }

    lines.push("");
    lines.push("## UI Primitives (`polyph`)");
    for (const primitive of digest.primitives) {
      lines.push(`- \`${primitive.signature}\` — ${primitive.description}`);
    }

    lines.push("");
    lines.push("## Examples");
    for (const { concept, code } of digest.concepts) {
      lines.push(`### ${concept}`, "```tsx", code, "```");
    }

    if (digest.app.schemas.length > 0) {
      lines.push("", "## App Schemas (`t`)");
      for (const { name, source, file } of digest.app.schemas) {
        lines.push(`- \`${name}\` = ${compactInlineText(source)} (\`${file}\`)`);
      }
    }

    if (digest.app.stores.length > 0) {
      lines.push("", "## App Stores (`store`)");
      for (const { name, states, file } of digest.app.stores) {
        lines.push(`- \`${name}\` states=[${states.join(",")}] (\`${file}\`)`);
      }
    }

    lines.push("");
    lines.push("## App API Endpoints (`query`)");
    if (digest.app.api.length === 0) {
      lines.push("_None found._");
    } else {
      for (const endpoint of digest.app.api) {
        const args = endpoint.args
          ? ` args=${compactInlineText(endpoint.args)}`
          : "";
        const returns = endpoint.returns
          ? ` -> ${compactInlineText(endpoint.returns)}`
          : "";
        const opt = endpoint.hasOptimistic ? " [optimistic]" : "";
        lines.push(
          `- \`${endpoint.name}\` (${endpoint.kind})${args}${returns}${opt} (\`${endpoint.file}\`)`,
        );
      }
    }

    lines.push("");
    lines.push("## App Routes (`routes`)");
    if (digest.app.routes.length === 0) {
      lines.push("_None found._");
    } else {
      for (const r of digest.app.routes) {
        const flags: string[] = [];
        if (r.hasGuard) flags.push("guard");
        if (r.params) flags.push(`params=${compactInlineText(r.params)}`);
        if (r.search) flags.push(`search=${compactInlineText(r.search)}`);
        const meta = flags.length > 0 ? ` [${flags.join(", ")}]` : "";
        lines.push(`- \`${r.name}\` \`${r.pattern}\`${meta} (\`${r.file}\`)`);
      }
    }

    if (digest.app.components.length > 0) {
      lines.push("");
      lines.push("## App Components");
      const byDir = new Map<string, AppComponentDigest[]>();
      for (const comp of digest.app.components) {
        const lastSlash = comp.file.lastIndexOf("/");
        const dir = lastSlash > 0 ? comp.file.slice(0, lastSlash) : ".";
        const group = byDir.get(dir) ?? [];
        group.push(comp);
        byDir.set(dir, group);
      }
      for (const [dir, comps] of byDir.entries()) {
        lines.push(`### \`${dir}\``);
        for (const comp of comps) {
          const details: string[] = [];
          if (comp.initial) details.push(`initial=${comp.initial}`);
          if (comp.states.length > 0) {
            details.push(`states=[${comp.states.join(",")}]`);
          }
          if (comp.props.length > 0) {
            details.push(`props={${formatFields(comp.propSchemas)}}`);
          }
          const meta = details.length > 0 ? ` (${details.join("; ")})` : "";
          lines.push(`- \`${comp.name}\`${meta} (\`${comp.file}\`)`);
          lines.push(...formatBehavior(comp));
        }
      }
    }

    lines.push("");
    lines.push("## Verification");
    lines.push(
      "- Scaffold component: `polyph new <Name> --dir src/domains/<domain>` (or `polyph new src/domains/<domain>/<Name>`)",
    );
    lines.push("- Static check: `polyph check --strict --json`; apply safe fixes with `--fix`");
    lines.push(
      "- Run examples & contracts: `polyph test --json` (use `mocks: [mock(endpoint, value)]`, `expect: { state, ctx, emitted, a11y }`); add `--suggest` for missing examples",
    );

    lines.push("- Explain a code: `polyph explain POLYPH420`");

    return lines.join("\n");
  }
}

function formatBehavior({
  events,
  transitions,
  queries,
  tasks,
  form,
}: AppComponentDigest): string[] {
  const parts = {
    events: events
      .map(({ name, payload }) =>
        payload ? `${name}: ${compactInlineText(payload)}` : name,
      )
      .join(", "),
    transitions: transitions.map(describeTransition).join(", "),
    queries: formatFields(queries),
    tasks: formatFields(tasks),
    form: form ? `submits ${form}` : "",
  };
  return Object.entries(parts).flatMap(([label, text]) =>
    text ? [`  - ${label}: ${text}`] : [],
  );
}

function formatFields(fields: Readonly<Record<string, string>>): string {
  return Object.entries(fields)
    .map(([name, source]) => `${name}: ${compactInlineText(source)}`)
    .join(", ");
}

/** The concepts that `code` uses, or all of them without `code`. */
export function selectConcepts(code?: string): ReadonlyArray<ConceptExample> {
  return code === undefined
    ? CONCEPT_EXAMPLES
    : CONCEPT_EXAMPLES.filter(({ usage }) => usage.test(code));
}
