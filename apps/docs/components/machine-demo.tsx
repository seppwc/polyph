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

interface TraceEntry {
  readonly id: number;
  readonly label: string;
  readonly state: MachineState;
  readonly title: string;
  readonly error: string | null;
  readonly edge?: ActiveRegion;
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
      t(", "),
      t("reset", "prop"),
      t(": "),
      t("null", "kw"),
      t(" },"),
    ],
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
      t("run", "prop"),
      t(": "),
      t("saveItem", "fn"),
      t("."),
      t("from", "fn"),
      t("(({ ctx }) => ({ "),
      t("title", "prop"),
      t(": ctx.title })),"),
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

const INITIAL_TRACE: TraceEntry = {
  id: 1,
  label: 'init -> "editing"',
  state: "editing",
  title: "Release v0.1",
  error: null,
};

export function MachineDemo() {
  const [state, setState] = useState<MachineState>("editing");
  const [title, setTitle] = useState("Release v0.1");
  const [error, setError] = useState<string | null>(null);
  const [simulateError, setSimulateError] = useState(false);
  const [pulseRegion, setPulseRegion] = useState<ActiveRegion | null>(null);
  const [logs, setLogs] = useState<TraceEntry[]>([INITIAL_TRACE]);
  const [inspectingId, setInspectingId] = useState<number | null>(null);
  const nextIdRef = useRef(2);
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

  const pushTrace = (
    label: string,
    nextState: MachineState,
    nextTitle: string,
    nextError: string | null,
    edge?: ActiveRegion,
  ) => {
    const id = nextIdRef.current++;
    setLogs((prev) => [
      { id, label, state: nextState, title: nextTitle, error: nextError, edge },
      ...prev.slice(0, 4),
    ]);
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
        const nextError = "Network timeout: failed to save";
        setState("editing");
        setError(nextError);
        triggerPulse("onError");
        pushTrace(
          'onError -> "editing" (error set)',
          "editing",
          title,
          nextError,
          "onError",
        );
      } else {
        setState("saved");
        setError(null);
        triggerPulse("onDone");
        pushTrace('onDone -> "saved"', "saved", title, null, "onDone");
      }
    }, 1100);

    return () => clearTimeout(timer);
  }, [state, simulateError, title]);

  const guardPasses = title.trim().length > 0;
  const canSubmit = state === "editing" && guardPasses;

  const handleTitleChange = (nextTitle: string) => {
    if (state !== "editing") return;
    setInspectingId(null);
    setTitle(nextTitle);
    setError(null);
    triggerPulse("setTitle");
    pushTrace(
      `setTitle -> "editing" (${nextTitle.length} chars)`,
      "editing",
      nextTitle,
      null,
      "setTitle",
    );
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (state !== "editing") return;
    setInspectingId(null);
    if (!guardPasses) {
      triggerPulse("submit");
      pushTrace(
        'submit -> blocked (guard: false)',
        "editing",
        title,
        error,
        "submit",
      );
      return;
    }
    triggerPulse("submit");
    setState("saving");
    pushTrace('submit -> "saving" (invoke)', "saving", title, error, "submit");
  };

  const handleReset = () => {
    if (state !== "saved") return;
    setInspectingId(null);
    setState("editing");
    setError(null);
    triggerPulse("reset");
    pushTrace('reset -> "editing"', "editing", title, null, "reset");
  };

  const handleInspect = (entry: TraceEntry) => {
    if (state === "saving") return;
    if (inspectingId === entry.id) {
      setInspectingId(null);
      return;
    }
    setInspectingId(entry.id);
    setState(entry.state);
    setTitle(entry.title);
    setError(entry.error);
    if (entry.edge) {
      triggerPulse(entry.edge);
    }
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
          <span>Statechart &amp; Live Preview</span>
          <span className={`polyph-state-pill is-${state}`}>{state}</span>
        </div>

        <div className="polyph-statechart" aria-label="Statechart diagram">
          <svg viewBox="0 0 360 118" className="polyph-statechart-svg">
            <defs>
              <marker
                id="polyph-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
              </marker>
            </defs>

            {/* setTitle self-loop */}
            <path
              d="M 42 36 C 32 10, 78 10, 68 36"
              className={[
                "polyph-edge",
                pulseRegion === "setTitle" ? "is-pulsed" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              markerEnd="url(#polyph-arrow)"
            />
            <text x="55" y="12" textAnchor="middle" className="polyph-edge-label">
              setTitle
            </text>

            {/* submit: editing -> saving */}
            <path
              d="M 96 52 L 138 52"
              className={[
                "polyph-edge",
                !guardPasses && state === "editing" ? "is-blocked" : "",
                pulseRegion === "submit" ? "is-pulsed" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              markerEnd="url(#polyph-arrow)"
            />
            <text x="117" y="45" textAnchor="middle" className="polyph-edge-label">
              submit
            </text>

            {/* onDone: saving -> saved */}
            <path
              d="M 218 52 L 260 52"
              className={[
                "polyph-edge",
                pulseRegion === "onDone" ? "is-pulsed" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              markerEnd="url(#polyph-arrow)"
            />
            <text x="239" y="45" textAnchor="middle" className="polyph-edge-label">
              onDone
            </text>

            {/* onError: saving -> editing */}
            <path
              d="M 168 72 Q 117 98 66 72"
              className={[
                "polyph-edge",
                pulseRegion === "onError" ? "is-error-pulsed" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              markerEnd="url(#polyph-arrow)"
            />
            <text x="117" y="99" textAnchor="middle" className="polyph-edge-label">
              onError
            </text>

            {/* reset: saved -> editing */}
            <path
              d="M 300 72 Q 178 118 56 72"
              className={[
                "polyph-edge",
                pulseRegion === "reset" ? "is-pulsed" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              markerEnd="url(#polyph-arrow)"
            />
            <text x="178" y="112" textAnchor="middle" className="polyph-edge-label">
              reset
            </text>

            {/* State nodes */}
            <g
              className={[
                "polyph-node",
                "is-editing",
                state === "editing" ? "is-current" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <rect x="16" y="36" width="80" height="34" rx="10" />
              <text x="56" y="57" textAnchor="middle">
                editing
              </text>
            </g>

            <g
              className={[
                "polyph-node",
                "is-saving",
                state === "saving" ? "is-current" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <rect x="140" y="36" width="78" height="34" rx="10" />
              <text x="179" y="57" textAnchor="middle">
                saving
              </text>
            </g>

            <g
              className={[
                "polyph-node",
                "is-saved",
                state === "saved" ? "is-current" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <rect x="262" y="36" width="78" height="34" rx="10" />
              <text x="301" y="57" textAnchor="middle">
                saved
              </text>
            </g>
          </svg>
        </div>

        <form onSubmit={handleSubmit} className="polyph-machine-form">
          <label className="polyph-machine-label">
            <span className="polyph-machine-label-row">
              <span>Item title</span>
              <span
                className={`polyph-guard-badge ${guardPasses ? "is-pass" : "is-fail"}`}
              >
                guard: {guardPasses ? "true" : "false"}
              </span>
            </span>
            <input
              type="text"
              value={title}
              disabled={state !== "editing"}
              onChange={(e) => handleTitleChange(e.target.value)}
              className="polyph-machine-input"
              placeholder="Clear to test guard..."
            />
          </label>

          {state === "saving" && (
            <div className="polyph-invoke-bar" role="status">
              <div className="polyph-invoke-bar-fill" />
            </div>
          )}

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
                key="reset-btn"
                type="button"
                onClick={handleReset}
                className="polyph-machine-btn"
              >
                Edit again (reset)
              </button>
            ) : (
              <>
                <button
                  key="submit-btn"
                  type="submit"
                  disabled={!canSubmit}
                  className="polyph-machine-btn"
                >
                  {state === "saving" ? "Saving..." : "Save (submit)"}
                </button>
                {state === "editing" && !guardPasses && (
                  <button
                    type="button"
                    onClick={() => handleSubmit()}
                    className="polyph-machine-btn is-secondary"
                  >
                    Test blocked submit
                  </button>
                )}
              </>
            )}
          </div>
        </form>

        <div className="polyph-machine-ctx">
          <div className="polyph-machine-section-title">ctx</div>
          <pre>{JSON.stringify({ title, error }, null, 2)}</pre>
        </div>

        <div className="polyph-machine-trace">
          <div className="polyph-machine-section-title">
            trace{" "}
            <span className="polyph-trace-hint">(click step to inspect)</span>
          </div>
          <ul>
            {logs.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => handleInspect(entry)}
                  className={[
                    "polyph-trace-btn",
                    inspectingId === entry.id ? "is-selected" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span>{entry.label}</span>
                  <span className="polyph-trace-state">{entry.state}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
