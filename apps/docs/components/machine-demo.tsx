import React, { useEffect, useRef, useState } from "react";

type MachineState = "editing" | "saving" | "saved";
type ActiveRegion =
  | "editing"
  | "setTitle"
  | "submit"
  | "saving"
  | "onDone"
  | "onError"
  | "saved"
  | "reset";

type TokenType =
  | "plain"
  | "kw"
  | "fn"
  | "str"
  | "prop"
  | "type"
  | "punct";

interface Token {
  text: string;
  type: TokenType;
}

const t = (text: string, type: TokenType = "plain"): Token => ({ text, type });

interface CodeLine {
  tokens: Token[];
  region?: ActiveRegion[];
}

const MACHINE_LINES: CodeLine[] = [
  {
    tokens: [
      t("const", "kw"),
      t(" "),
      t("form", "type"),
      t(" = "),
      t("machine", "fn"),
      t("({"),
    ],
  },
  {
    tokens: [t("  "), t("initial", "prop"), t(": "), t('"editing"', "str"), t(",")],
  },
  {
    tokens: [
      t("  "),
      t("ctx", "prop"),
      t(": { "),
      t("title", "prop"),
      t(": "),
      t('"Release v0.1"', "str"),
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
  },
  { tokens: [t("  "), t("states", "prop"), t(": {")] },
  {
    tokens: [t("    "), t("editing", "prop"), t(": {")],
    region: ["editing"],
  },
  { tokens: [t("      "), t("on", "prop"), t(": {")], region: ["editing"] },
  {
    tokens: [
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
    region: ["editing", "setTitle"],
  },
  {
    tokens: [
      t("        "),
      t("submit", "prop"),
      t(": { "),
      t("to", "prop"),
      t(": "),
      t('"saving"', "str"),
      t(", "),
      t("guard", "prop"),
      t(": (ctx) => ctx.title."),
      t("trim", "fn"),
      t("().length > 0 },"),
    ],
    region: ["editing", "submit"],
  },
  { tokens: [t("      },")], region: ["editing"] },
  { tokens: [t("    },")], region: ["editing"] },
  {
    tokens: [t("    "), t("saving", "prop"), t(": {")],
    region: ["saving"],
  },
  { tokens: [t("      "), t("invoke", "prop"), t(": {")], region: ["saving"] },
  {
    tokens: [
      t("        "),
      t("src", "prop"),
      t(": (ctx) => "),
      t("saveItem", "fn"),
      t("(ctx.title),"),
    ],
    region: ["saving"],
  },
  {
    tokens: [
      t("        "),
      t("onDone", "prop"),
      t(": { "),
      t("to", "prop"),
      t(": "),
      t('"saved"', "str"),
      t(" },"),
    ],
    region: ["saving", "onDone"],
  },
  {
    tokens: [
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
    region: ["saving", "onError"],
  },
  { tokens: [t("      },")], region: ["saving"] },
  { tokens: [t("    },")], region: ["saving"] },
  { tokens: [t("    "), t("saved", "prop"), t(": {")], region: ["saved"] },
  { tokens: [t("      "), t("on", "prop"), t(": {")], region: ["saved"] },
  {
    tokens: [
      t("        "),
      t("reset", "prop"),
      t(": { "),
      t("to", "prop"),
      t(": "),
      t('"editing"', "str"),
      t(", "),
      t("assign", "prop"),
      t(": () => ({ "),
      t("error", "prop"),
      t(": "),
      t("null", "kw"),
      t(" }) },"),
    ],
    region: ["saved", "reset"],
  },
  { tokens: [t("      },")], region: ["saved"] },
  { tokens: [t("    },")], region: ["saved"] },
  { tokens: [t("  },")] },
  { tokens: [t("});")] },
];

export function MachineDemo() {
  const [state, setState] = useState<MachineState>("editing");
  const [title, setTitle] = useState("Release v0.1");
  const [error, setError] = useState<string | null>(null);
  const [simulateError, setSimulateError] = useState(false);
  const [pulseRegion, setPulseRegion] = useState<ActiveRegion | null>(null);
  const [logs, setLogs] = useState<string[]>(['init -> "editing"']);
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerPulse = (region: ActiveRegion) => {
    if (pulseTimer.current) {
      clearTimeout(pulseTimer.current);
    }
    setPulseRegion(region);
    pulseTimer.current = setTimeout(() => {
      setPulseRegion(null);
    }, 650);
  };

  useEffect(() => {
    return () => {
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
    };
  }, []);

  useEffect(() => {
    if (state !== "saving") return;

    const timer = setTimeout(() => {
      if (simulateError) {
        setState("editing");
        setError("Network timeout: failed to save");
        triggerPulse("onError");
        setLogs((prev) => [
          'onError -> "editing" (error set)',
          ...prev.slice(0, 3),
        ]);
      } else {
        setState("saved");
        setError(null);
        triggerPulse("onDone");
        setLogs((prev) => ['onDone -> "saved"', ...prev.slice(0, 3)]);
      }
    }, 1100);

    return () => clearTimeout(timer);
  }, [state, simulateError]);

  const canSubmit = state === "editing" && title.trim().length > 0;

  const handleTitleChange = (nextTitle: string) => {
    if (state !== "editing") return;
    setTitle(nextTitle);
    setError(null);
    triggerPulse("setTitle");
    setLogs((prev) => ['setTitle -> "editing" (ctx)', ...prev.slice(0, 3)]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    triggerPulse("submit");
    setState("saving");
    setLogs((prev) => ['submit -> "saving" (invoke)', ...prev.slice(0, 3)]);
  };

  const handleReset = () => {
    if (state !== "saved") return;
    setState("editing");
    setError(null);
    triggerPulse("reset");
    setLogs((prev) => ['reset -> "editing"', ...prev.slice(0, 3)]);
  };

  const isLineActive = (line: CodeLine): boolean => {
    if (!line.region) return false;
    if (pulseRegion && line.region.includes(pulseRegion)) return true;
    return line.region.includes(state);
  };

  const isLinePulsed = (line: CodeLine): boolean => {
    if (!line.region || !pulseRegion) return false;
    return line.region.includes(pulseRegion);
  };

  return (
    <div className="polyph-machine-demo">
      <div className="polyph-machine-demo-code">
        <div className="polyph-hero-editor-header">
          <div className="polyph-hero-editor-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="polyph-hero-editor-tab">form-machine.ts</div>
          <div className="polyph-machine-demo-badge">
            state: <strong>{state}</strong>
          </div>
        </div>
        <pre className="polyph-hero-editor-code">
          <code>
            {MACHINE_LINES.map((line, index) => {
              const active = isLineActive(line);
              const pulsed = isLinePulsed(line);
              return (
                <div
                  key={index}
                  className={[
                    "polyph-machine-line",
                    active ? "is-active" : "",
                    pulsed ? "is-pulsed" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className="polyph-hero-editor-linenum">
                    {index + 1}
                  </span>
                  <span className="polyph-machine-linetext">
                    {line.tokens.map((tok, i) => (
                      <span key={i} className={`polyph-tok-${tok.type}`}>
                        {tok.text}
                      </span>
                    ))}
                  </span>
                </div>
              );
            })}
          </code>
        </pre>
      </div>

      <div className="polyph-machine-demo-preview">
        <div className="polyph-machine-preview-header">
          <span>Live Preview</span>
          <span className={`polyph-state-pill is-${state}`}>{state}</span>
        </div>

        <form onSubmit={handleSubmit} className="polyph-machine-form">
          <label className="polyph-machine-label">
            Item title
            <input
              type="text"
              value={title}
              disabled={state !== "editing"}
              onChange={(e) => handleTitleChange(e.target.value)}
              className="polyph-machine-input"
              placeholder="Enter a title..."
            />
          </label>

          {error && (
            <p className="polyph-machine-error" role="alert">
              {error}
            </p>
          )}

          <label className="polyph-machine-checkbox">
            <input
              type="checkbox"
              checked={simulateError}
              disabled={state === "saving"}
              onChange={(e) => setSimulateError(e.target.checked)}
            />
            <span>Simulate invoke error</span>
          </label>

          <div className="polyph-machine-actions">
            {state === "saved" ? (
              <button
                type="button"
                onClick={handleReset}
                className="polyph-machine-btn"
              >
                Edit again (reset)
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSubmit}
                className="polyph-machine-btn"
              >
                {state === "saving" ? "Saving..." : "Save (submit)"}
              </button>
            )}
          </div>
        </form>

        <div className="polyph-machine-ctx">
          <div className="polyph-machine-section-title">ctx</div>
          <pre>{JSON.stringify({ title, error }, null, 2)}</pre>
        </div>

        <div className="polyph-machine-trace">
          <div className="polyph-machine-section-title">trace</div>
          <ul>
            {logs.map((entry, idx) => (
              <li key={idx}>{entry}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
