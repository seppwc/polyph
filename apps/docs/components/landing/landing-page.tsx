import React from "react";
import Link from "next/link";
import { MachineDemo } from "../machine-demo";
import { HeroMark, HeroMarkFade } from "./hero-mark";
import { InstallCommand } from "./install-command";
import styles from "./landing-page.module.css";

const INSTALL_COMMAND =
  "pnpm add polyph && pnpm add -D @polyph/cli @polyph/compiler vite@6 typescript@5";

const FORGOTTEN_ERROR_CODE = `saving: {
  invoke: {
    run: saveDraft.from(({ props }) => ({ id: props.id })),
    onDone: { to: "idle" },
  },
},`;

const SOLID_COMPONENT_CODE = `import { Switch } from "@kobalte/core/switch";

<Switch checked={ctx.hasAlerts} onChange={(isOn) => send("setAlerts", isOn)}>
  <Switch.Input />
  <Switch.Control>
    <Switch.Thumb />
  </Switch.Control>
  <Switch.Label>Alerts</Switch.Label>
</Switch>`;

const MCP_CONFIG = `{
  "mcpServers": {
    "polyph": {
      "command": "pnpm",
      "args": ["exec", "polyph", "mcp"]
    }
  }
}`;

const RUNNING_APP_EXCERPT = `"component": "Checkout",
"state": "delivery",
"ctx": {
  "address": "12 Rue Cler",
  "express": false,
  "error": null
},
"a11y": [
  …
  { "role": "button", "name": "Back" },
  { "role": "button", "name": "Continue to review" }
]`;

const COUNTEREXAMPLE_STEPS = [
  { event: "next", state: "delivery" },
  { event: "next", state: "review" },
  { event: "confirm", state: "placing" },
];

const PREVENTED_BUGS = [
  {
    bug: "A failed request that nobody notices",
    prevention: "Every request must say what happens on failure.",
    code: "POLYPH410",
  },
  {
    bug: "A page that is blank while it loads",
    prevention: "Showing data means handling loading and error as well.",
    code: "POLYPH510",
  },
  {
    bug: "Text that stops updating",
    prevention: "Values that the view reads only once are reported.",
    code: "POLYPH420",
  },
  {
    bug: "A step that leads nowhere",
    prevention: "Transitions to states that do not exist are errors.",
    code: "POLYPH412",
  },
  {
    bug: "Server data copied and out of date",
    prevention: "Query results cannot be stored in component state.",
    code: "POLYPH408",
  },
];

const LOOP_STEPS = [
  {
    command: "polyph digest",
    description: "Gives the agent a short description of the API and your app.",
  },
  {
    command: "polyph check",
    description: "Reports mistakes with a reason and a suggested fix.",
  },
  {
    command: "polyph test",
    description:
      "Runs the examples in each component, and random events against its rules.",
  },
];

const TUTORIALS = [
  {
    title: "Reading list app",
    outcome: "A complete small app with data, a form and pages",
    href: "/docs/tutorials/reading-list",
  },
  {
    title: "Sign-up form",
    outcome: "Validation, saving, and a clear message when it fails",
    href: "/docs/tutorials/sign-up-form",
  },
  {
    title: "Search as you type",
    outcome: "One request per pause, without a flashing list",
    href: "/docs/tutorials/live-search",
  },
  {
    title: "Instant delete",
    outcome: "Rows that vanish at once and return if the server refuses",
    href: "/docs/tutorials/optimistic-delete",
  },
  {
    title: "Protected pages",
    outcome: "Sign-in, a guarded route and a session that survives a reload",
    href: "/docs/tutorials/protected-pages",
  },
  {
    title: "Multi-step checkout",
    outcome: "Steps nobody can skip, and a rule that proves it",
    href: "/docs/tutorials/checkout-steps",
  },
];

/** Rendered twice: as the heading, and to size the blocks cut out of the mark behind it. */
function Headline() {
  return (
    <>
      Built for <span className={styles.headlineHighlight}>AI</span> to write.
      Built for <span className={styles.besideMark}>you</span> to{" "}
      <span className={`${styles.headlineHighlight} ${styles.besideMark}`}>
        trust
      </span>
      .
    </>
  );
}

export function LandingPage() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.masthead}>
          <HeroMarkFade />
          <div className={styles.heroArt} aria-hidden="true">
            <HeroMark />
            <div className={`${styles.headline} ${styles.cutout}`}>
              <span className={styles.cutoutLines}>
                <Headline />
              </span>
            </div>
          </div>
          <h1 className={styles.headline}>
            <Headline />
          </h1>
        </div>
        <p className={styles.lead}>
          Polyph is a TypeScript frontend framework with one way to do each
          thing. The compiler catches what coding agents tend to forget, and
          tells them how to fix it.
        </p>
        <div className={styles.actions}>
          <Link className={styles.primaryAction} href="/docs/getting-started">
            Get started
          </Link>
          <Link className={styles.secondaryAction} href="/docs/tutorials">
            Follow a tutorial
          </Link>
        </div>
        <InstallCommand command={INSTALL_COMMAND} />
      </header>

      <section className={styles.section}>
        <h2>Behavior you can read</h2>
        <p className={styles.sectionLead}>
          A component lists the states it can be in and what leads from one to
          the next. Save the form, or make saving fail, and follow along in the
          code.
        </p>
        <MachineDemo />
      </section>

      <section className={styles.section}>
        <h2>Errors that say what to do</h2>
        <p className={styles.sectionLead}>
          This code forgets that saving can fail. The build stops, and the
          message carries the reason and the fix, as text for you and as JSON
          for an agent.
        </p>
        <div className={styles.pair}>
          <figure className={styles.panel}>
            <figcaption>SaveButton.polyph.tsx</figcaption>
            <pre>
              <code>{FORGOTTEN_ERROR_CODE}</code>
            </pre>
          </figure>
          <figure className={styles.panel}>
            <figcaption>polyph check</figcaption>
            <pre className={styles.wrapped}>
              <span className={styles.failure}>error POLYPH410</span>: invoke
              block is missing required &quot;onError&quot; transition.{"\n\n"}
              <span className={styles.label}>why</span> Every async invoke must
              explicitly handle errors to prevent silent failures.{"\n\n"}
              <span className={styles.label}>fix</span> Add an onError
              transition object.{"\n"}
              {
                "onError: { to: ..., assign: (_, env) => ({ error: env.error.message }) }"
              }
            </pre>
          </figure>
        </div>
      </section>

      <section className={styles.section}>
        <h2>It finds the path you did not think of</h2>
        <p className={styles.sectionLead}>
          Write down what must never happen, such as an order without an
          address.
          <code> polyph test</code> sends random events and reports the shortest
          way to break the rule. This is what it finds when a checkout lets
          people continue too early:
        </p>
        <ol className={styles.path}>
          <li>
            <span className={styles.state}>address</span>
          </li>
          {COUNTEREXAMPLE_STEPS.map(({ event, state }) => (
            <li key={state}>
              <span className={styles.event}>{event}</span>
              <span
                className={
                  state === "placing" ? styles.brokenState : styles.state
                }
              >
                {state}
              </span>
            </li>
          ))}
        </ol>
        <p className={styles.verdict}>
          Violated <code>contract.never[0]</code> after 3 events: placing an
          order with an empty address.
        </p>
        <p>
          <Link href="/docs/tutorials/checkout-steps">
            Build this checkout and break it yourself
          </Link>
        </p>
      </section>

      <section className={styles.section}>
        <h2>Bugs that stop at the compiler</h2>
        <ul className={styles.bugs}>
          {PREVENTED_BUGS.map(({ bug, prevention, code }) => (
            <li key={code}>
              <h3>{bug}</h3>
              <p>{prevention}</p>
              <Link href={`/docs/diagnostics#${code.toLowerCase()}`}>
                {code}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section}>
        <h2>Bring your SolidJS components</h2>
        <p className={styles.sectionLead}>
          Polyph renders with SolidJS, so you do not start from an empty shelf.
          Use accessible dialogs, switches and sliders from Kobalte or Ark UI,
          and icons from Lucide. They draw the interface, and your states decide
          what it does.
        </p>
        <figure className={styles.panel}>
          <figcaption>Settings.polyph.tsx</figcaption>
          <pre>{SOLID_COMPONENT_CODE}</pre>
        </figure>
        <p className={styles.afterPanel}>
          <Link href="/docs/guides/solid-libraries">
            Use a SolidJS library in Polyph
          </Link>
        </p>
      </section>

      <section className={styles.section}>
        <h2>Three commands close the loop</h2>
        <p className={styles.sectionLead}>
          An agent can write a component, check it and correct it without a
          browser or a running server.
        </p>
        <ol className={styles.loop}>
          {LOOP_STEPS.map(({ command, description }) => (
            <li key={command}>
              <code>{command}</code>
              <p>{description}</p>
            </li>
          ))}
        </ol>
        <p>
          <Link href="/docs/guides/coding-agents">
            Set up your coding agent
          </Link>
        </p>
      </section>

      <section className={styles.section}>
        <h2>Your agent sees the app you have open</h2>
        <p className={styles.sectionLead}>
          Polyph comes with an MCP server. Through it, your agent reads the page
          in your browser during development: its state, its data and the buttons
          on screen, without a screenshot. It can also check, test and look up
          errors with the same tools you use.
        </p>
        <div className={styles.pair}>
          <figure className={styles.panel}>
            <figcaption>Your agent&apos;s MCP settings</figcaption>
            <pre>{MCP_CONFIG}</pre>
          </figure>
          <figure className={styles.panel}>
            <figcaption>What polyph_app returns, shortened</figcaption>
            <pre>{RUNNING_APP_EXCERPT}</pre>
          </figure>
        </div>
        <p className={styles.afterPanel}>
          <Link href="/docs/cli#connect-an-agent-polyph-mcp">
            Connect your agent
          </Link>
        </p>
      </section>

      <section className={styles.section}>
        <h2>Know the limits first</h2>
        <ul className={styles.limits}>
          <li>
            <strong>Polyph is young.</strong> It is below version 1.0, and minor
            releases can break code.
          </li>
          <li>
            <strong>Pages render in the browser only.</strong> There is no
            server rendering.
          </li>
          <li>
            <strong>React components do not work in it,</strong> and neither do
            libraries made for Solid 2.
          </li>
          <li>
            <strong>It needs Vite 5 or 6.</strong>
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>Learn it by building something</h2>
        <ul className={styles.tutorials}>
          {TUTORIALS.map(({ title, outcome, href }) => (
            <li key={href}>
              <Link href={href}>
                <strong>{title}</strong>
                <span>{outcome}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p>
          Prefer reference pages?{" "}
          <Link href="/docs">Read the documentation</Link>.
        </p>
      </section>
    </main>
  );
}
