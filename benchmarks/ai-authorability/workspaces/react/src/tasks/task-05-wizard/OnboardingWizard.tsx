import { useMachine } from "@xstate/react";
import { assign, fromPromise, setup } from "xstate";
import { submitProfile } from "../../shared/api";
import styles from "./OnboardingWizard.module.css";

interface WizardContext {
  name: string;
  role: string;
  error: string | null;
}

type WizardEvent =
  | { type: "CHANGE_NAME"; value: string }
  | { type: "CHANGE_ROLE"; value: string }
  | { type: "NEXT" }
  | { type: "BACK" }
  | { type: "FINISH" };

const wizardMachine = setup({
  types: {
    context: {} as WizardContext,
    events: {} as WizardEvent,
  },
  actors: {
    submitProfileActor: fromPromise(
      async ({ input }: { input: { name: string; role: string } }) =>
        submitProfile(input),
    ),
  },
}).createMachine({
  id: "onboardingWizard",
  initial: "step1",
  context: {
    name: "",
    role: "",
    error: null,
  },
  states: {
    step1: {
      on: {
        CHANGE_NAME: {
          actions: assign({
            name: ({ event }) => event.value,
            error: null,
          }),
        },
        NEXT: {
          guard: ({ context }) => context.name.trim().length > 0,
          target: "step2",
        },
      },
    },
    step2: {
      on: {
        CHANGE_ROLE: {
          actions: assign({
            role: ({ event }) => event.value,
            error: null,
          }),
        },
        BACK: {
          target: "step1",
        },
        FINISH: {
          guard: ({ context }) => context.role.trim().length > 0,
          target: "submitting",
          actions: assign({ error: null }),
        },
      },
    },
    submitting: {
      invoke: {
        src: "submitProfileActor",
        input: ({ context }) => ({
          name: context.name.trim(),
          role: context.role.trim(),
        }),
        onDone: {
          target: "done",
          actions: assign({
            name: ({ context, event }) =>
              event.output.name || context.name.trim(),
            role: ({ context, event }) =>
              event.output.role || context.role.trim(),
          }),
        },
        onError: {
          target: "step2",
          actions: assign({
            error: ({ event }) =>
              event.error instanceof Error
                ? event.error.message
                : "Failed to save profile",
          }),
        },
      },
    },
    done: {
      type: "final",
    },
  },
});

export function OnboardingWizard() {
  const [state, send] = useMachine(wizardMachine);
  const { name, role, error } = state.context;

  if (state.matches("submitting")) {
    return (
      <div role="status" className={styles.status}>
        Submitting...
      </div>
    );
  }

  if (state.matches("done")) {
    return (
      <div className={styles.welcome}>
        {`Welcome, ${name} (${role})!`}
      </div>
    );
  }

  if (state.matches("step2")) {
    return (
      <div className={styles.container}>
        <input
          type="text"
          aria-label="Role"
          className={styles.input}
          value={role}
          onChange={(event) =>
            send({ type: "CHANGE_ROLE", value: event.target.value })
          }
        />

        {error && (
          <div role="alert" className={styles.error}>
            {error}
          </div>
        )}

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => send({ type: "BACK" })}
          >
            Back
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={role.trim().length === 0}
            onClick={() => send({ type: "FINISH" })}
          >
            Finish
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <input
        type="text"
        aria-label="Full name"
        className={styles.input}
        value={name}
        onChange={(event) =>
          send({ type: "CHANGE_NAME", value: event.target.value })
        }
      />

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primaryButton}
          disabled={name.trim().length === 0}
          onClick={() => send({ type: "NEXT" })}
        >
          Next
        </button>
      </div>
    </div>
  );
}
