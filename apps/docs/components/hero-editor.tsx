import React from "react";

type TokenType =
  | "plain"
  | "kw"
  | "fn"
  | "str"
  | "prop"
  | "type"
  | "tag"
  | "punct"
  | "comment";

interface Token {
  text: string;
  type: TokenType;
}

const t = (text: string, type: TokenType = "plain"): Token => ({ text, type });

const CODE_LINES: Token[][] = [
  [
    t("import", "kw"),
    t(" { "),
    t("component", "fn"),
    t(", "),
    t("query", "fn"),
    t(", "),
    t("t", "fn"),
    t(" } "),
    t("from", "kw"),
    t(" "),
    t('"polyph"', "str"),
    t(";"),
  ],
  [],
  [
    t("const", "kw"),
    t(" "),
    t("saveTodo", "fn"),
    t(" = "),
    t("query", "fn"),
    t("."),
    t("write", "fn"),
    t("({"),
  ],
  [
    t("  "),
    t("args", "prop"),
    t(": "),
    t("t", "fn"),
    t("."),
    t("object", "fn"),
    t("({ "),
    t("title", "prop"),
    t(": "),
    t("t", "fn"),
    t("."),
    t("string", "fn"),
    t("() }),"),
  ],
  [
    t("  "),
    t("returns", "prop"),
    t(": "),
    t("t", "fn"),
    t("."),
    t("object", "fn"),
    t("({ "),
    t("id", "prop"),
    t(": "),
    t("t", "fn"),
    t("."),
    t("string", "fn"),
    t("() }),"),
  ],
  [
    t("  "),
    t("run", "prop"),
    t(": "),
    t("async", "kw"),
    t(" ({ title }) => "),
    t("fetch", "fn"),
    t("("),
    t('"/api/todos"', "str"),
    t(", { "),
    t("method", "prop"),
    t(": "),
    t('"POST"', "str"),
    t(", "),
    t("body", "prop"),
    t(": JSON."),
    t("stringify", "fn"),
    t("({ title }) })."),
    t("then", "fn"),
    t("((r) => r."),
    t("json", "fn"),
    t("()),"),
  ],
  [t("});")],
  [],
  [
    t("export const", "kw"),
    t(" "),
    t("TodoForm", "type"),
    t(" = "),
    t("component", "fn"),
    t("("),
    t('"TodoForm"', "str"),
    t(", {"),
  ],
  [
    t("  "),
    t("props", "prop"),
    t(": { "),
    t("onSaved", "prop"),
    t(": "),
    t("t", "fn"),
    t("."),
    t("event", "fn"),
    t("("),
    t("t", "fn"),
    t("."),
    t("string", "fn"),
    t("()) },"),
  ],
  [
    t("  "),
    t("events", "prop"),
    t(": { "),
    t("setTitle", "prop"),
    t(": "),
    t("t", "fn"),
    t("."),
    t("string", "fn"),
    t("(), "),
    t("submit", "prop"),
    t(": "),
    t("null", "kw"),
    t(" },"),
  ],
  [t("  "), t("initial", "prop"), t(": "), t('"editing"', "str"), t(",")],
  [
    t("  "),
    t("ctx", "prop"),
    t(": { "),
    t("title", "prop"),
    t(": "),
    t('""', "str"),
    t(", "),
    t("error", "prop"),
    t(": "),
    t("null", "kw"),
    t(" "),
    t("as", "kw"),
    t(" "),
    t("string", "type"),
    t(" | "),
    t("null", "kw"),
    t(" },"),
  ],
  [t("  "), t("states", "prop"), t(": {"),],
  [t("    "), t("editing", "prop"), t(": {"),],
  [t("      "), t("on", "prop"), t(": {"),],
  [
    t("        "),
    t("setTitle", "prop"),
    t(": { "),
    t("assign", "prop"),
    t(": (_, env) => ({ "),
    t("title", "prop"),
    t(": env.event, "),
    t("error", "prop"),
    t(": "),
    t("null", "kw"),
    t(" }) },"),
  ],
  [
    t("        "),
    t("submit", "prop"),
    t(": { "),
    t("to", "prop"),
    t(": "),
    t('"saving"', "str"),
    t(", "),
    t("guard", "prop"),
    t(": (ctx) => ctx.title.length > 0 },"),
  ],
  [t("      },")],
  [t("    },")],
  [t("    "), t("saving", "prop"), t(": {"),],
  [t("      "), t("invoke", "prop"), t(": {"),],
  [
    t("        "),
    t("run", "prop"),
    t(": "),
    t("saveTodo", "fn"),
    t("."),
    t("from", "fn"),
    t("(({ ctx }) => ({ "),
    t("title", "prop"),
    t(": ctx.title })),"),
  ],
  [
    t("        "),
    t("onDone", "prop"),
    t(": { "),
    t("to", "prop"),
    t(": "),
    t('"editing"', "str"),
    t(", "),
    t("assign", "prop"),
    t(": () => ({ "),
    t("title", "prop"),
    t(": "),
    t('""', "str"),
    t(" }) },"),
  ],
  [
    t("        "),
    t("onError", "prop"),
    t(": { "),
    t("to", "prop"),
    t(": "),
    t('"editing"', "str"),
    t(", "),
    t("assign", "prop"),
    t(": (_, env) => ({ "),
    t("error", "prop"),
    t(": env.error.message }) },"),
  ],
  [t("      },")],
  [t("    },")],
  [t("  },")],
  [
    t("  "),
    t("contract", "prop"),
    t(": {"),
  ],
  [
    t("    "),
    t("never", "prop"),
    t(": [(snap) => snap.state === "),
    t('"saving"', "str"),
    t(" && snap.ctx.title.length === 0],"),
  ],
  [t("  },")],
  [
    t("  "),
    t("view", "prop"),
    t(": ({ ctx, send, can }) => ("),
  ],
  [
    t("    <"),
    t("form", "tag"),
    t(" "),
    t("onSubmit", "prop"),
    t("={(e) => { e."),
    t("preventDefault", "fn"),
    t("(); "),
    t("send", "fn"),
    t("("),
    t('"submit"', "str"),
    t("); }}>"),
  ],
  [
    t("      <"),
    t("input", "tag"),
    t(" "),
    t("value", "prop"),
    t("={ctx.title} "),
    t("onInput", "prop"),
    t("={(e) => "),
    t("send", "fn"),
    t("("),
    t('"setTitle"', "str"),
    t(", e.currentTarget.value)} />"),
  ],
  [
    t("      <"),
    t("button", "tag"),
    t(" "),
    t("type", "prop"),
    t("="),
    t('"submit"', "str"),
    t(" "),
    t("disabled", "prop"),
    t("={!"),
    t("can", "fn"),
    t("("),
    t('"submit"', "str"),
    t(")}>Save</"),
    t("button", "tag"),
    t(">"),
  ],
  [t("    </"), t("form", "tag"), t(">")],
  [t("  ),")],
  [
    t("  "),
    t("examples", "prop"),
    t(": [{"),
  ],
  [
    t("    "),
    t("name", "prop"),
    t(": "),
    t('"saves non-empty title"', "str"),
    t(","),
  ],
  [
    t("    "),
    t("mocks", "prop"),
    t(": "),
    t("new", "kw"),
    t(" "),
    t("Map", "type"),
    t("([["),
    t("saveTodo", "fn"),
    t(", { "),
    t("id", "prop"),
    t(": "),
    t('"1"', "str"),
    t(" }]]),"),
  ],
  [
    t("    "),
    t("steps", "prop"),
    t(": [{ "),
    t("send", "prop"),
    t(": "),
    t('"setTitle"', "str"),
    t(", "),
    t("payload", "prop"),
    t(": "),
    t('"Ship"', "str"),
    t(" }, { "),
    t("send", "prop"),
    t(": "),
    t('"submit"', "str"),
    t(" }],"),
  ],
  [
    t("    "),
    t("expect", "prop"),
    t(": { "),
    t("state", "prop"),
    t(": "),
    t('"editing"', "str"),
    t(", "),
    t("ctx", "prop"),
    t(": { "),
    t("title", "prop"),
    t(": "),
    t('""', "str"),
    t(" } },"),
  ],
  [t("  }],")],
  [t("});")],
];

export function HeroEditor() {
  return (
    <div className="polyph-hero-editor-scene">
      <div className="polyph-hero-editor">
        <div className="polyph-hero-editor-header">
          <div className="polyph-hero-editor-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="polyph-hero-editor-tab">TodoForm.polyph.tsx</div>
          <div className="polyph-hero-editor-status">
            <span className="polyph-hero-editor-status-dot" />
            polyph check: 0 errors
          </div>
        </div>
        <pre className="polyph-hero-editor-code">
          <code>
            {CODE_LINES.map((tokens, index) => (
              <div key={index} className="polyph-hero-editor-line">
                <span className="polyph-hero-editor-linenum">{index + 1}</span>
                <span className="polyph-hero-editor-linetext">
                  {tokens.length === 0
                    ? " "
                    : tokens.map((tok, i) => (
                        <span
                          key={i}
                          className={`polyph-tok-${tok.type}`}
                        >
                          {tok.text}
                        </span>
                      ))}
                </span>
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
