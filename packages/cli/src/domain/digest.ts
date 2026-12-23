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

export interface AppComponentDigest {
  readonly name: string;
  readonly initial?: string;
  readonly states: ReadonlyArray<string>;
  readonly props: ReadonlyArray<string>;
  readonly uses: ReadonlyArray<string>;
  readonly file: string;
}

export interface PolyphDigest {
  readonly rootDir: string;
  readonly packages: ReadonlyArray<PackageApiDigest>;
  readonly primitives: ReadonlyArray<PrimitiveDigest>;
  readonly app: {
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
    lines.push("## App API Endpoints (`defineApi`)");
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
            details.push(`props=[${comp.props.join(",")}]`);
          }
          const meta = details.length > 0 ? ` (${details.join("; ")})` : "";
          lines.push(`- \`${comp.name}\`${meta} (\`${comp.file}\`)`);
        }
      }
    }

    lines.push("");
    lines.push("## Verification");
    lines.push(
      "- Scaffold component: `polyph new <Name> --dir src/domains/<domain>` (or `polyph new src/domains/<domain>/<Name>`)",
    );
    lines.push("- Static check: `polyph check --strict --json`");
    lines.push(
      "- Run examples & contracts: `polyph test --json` (use `mocks: new Map([[endpoint, value]])`, `expect: { state, ctx, emitted, a11y }`)",
    );

    return lines.join("\n");
  }
}
