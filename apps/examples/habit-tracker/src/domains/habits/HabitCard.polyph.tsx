import { component, Link, t } from "polyph";
import { defineStyles } from "vaporcss";
import { HabitSchema } from "./habits.api";
import { appRoutes } from "../../app/routes";
import { sharedStyles } from "../../app/styles";

const styles = defineStyles({
  card: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    padding: "0.875rem 0.5rem",
    borderBottom: "1px solid #f1f5f9",
  },
  left: {
    display: "flex",
    alignItems: "center",
    gap: "0.75rem",
    minWidth: 0,
    flex: 1,
  },
  checkBtn: {
    width: "26px",
    height: "26px",
    padding: 0,
    borderRadius: "8px",
    border: "1.5px solid #cbd5e1",
    backgroundColor: "#ffffff",
    color: "#064e3b",
    fontSize: "0.8125rem",
    fontWeight: 700,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    cursor: "pointer",
    transition: "background-color 0.15s ease, border-color 0.15s ease",
    "&:hover:not(:disabled)": {
      borderColor: "#10b981",
    },
  },
  checkBtnDone: {
    borderColor: "#059669",
    backgroundImage: "linear-gradient(135deg, #34d399 0%, #10b981 100%)",
    backgroundColor: "#10b981",
  },
  info: {
    display: "flex",
    flexDirection: "column",
    gap: "0.2rem",
    minWidth: 0,
  },
  title: {
    fontSize: "0.95rem",
    fontWeight: 600,
    color: "#0f172a",
  },
  titleDone: {
    color: "#64748b",
  },
  metaRow: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    flexWrap: "wrap",
    fontSize: "0.75rem",
    color: "#64748b",
  },
  badge: {
    display: "inline-flex",
    alignItems: "center",
    padding: "0.125rem 0.5rem",
    borderRadius: "999px",
    backgroundColor: "#f1f5f9",
    color: "#475569",
    fontWeight: 600,
  },
  streakBadge: {
    backgroundColor: "#ecfdf5",
    color: "#047857",
  },
  goalBadge: {
    backgroundColor: "#fef3c7",
    color: "#b45309",
  },
  actions: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    flexShrink: 0,
  },
  actionBtn: {
    padding: "0.375rem 0.75rem",
    fontSize: "0.8125rem",
  },
});

export const HabitCard = component("HabitCard", {
  props: {
    habit: HabitSchema,
    goalStreak: t.default(t.int(), 7),
    busy: t.default(t.boolean(), false),
    onToggle: t.event(HabitSchema),
    onDelete: t.event(t.object({ id: t.string() })),
  },
  events: {
    requestDelete: null,
    cancelDelete: null,
    confirmDelete: null,
    reset: null,
  },
  initial: "idle",
  ctx: { confirmCount: 0 },
  states: {
    idle: {
      on: {
        requestDelete: {
          to: "confirming",
          assign: (ctx) => ({ confirmCount: ctx.confirmCount + 1 }),
        },
      },
    },
    confirming: {
      on: {
        cancelDelete: {
          to: "idle",
        },
        confirmDelete: {
          to: "deleted",
        },
      },
    },
    deleted: {
      on: {
        reset: {
          to: "idle",
        },
      },
    },
  },
  contract: {
    never: [
      (snap) => Number(snap.ctx.confirmCount) < 0,
      (snap) =>
        snap.state === "confirming" && Number(snap.ctx.confirmCount) === 0,
    ],
  },
  view: (v) => {
    const { props, send, emit } = v;
    return (
      <li class={styles.card}>
        <div class={styles.left}>
          <button
            class={
              props.habit.completedToday
                ? `${styles.checkBtn} ${styles.checkBtnDone}`
                : styles.checkBtn
            }
            type="button"
            disabled={props.busy}
            aria-label={
              props.habit.completedToday
                ? `Undo check-in for ${props.habit.name}`
                : `Check in ${props.habit.name}`
            }
            onClick={() => emit("onToggle", props.habit)}
          >
            {props.habit.completedToday ? "✓" : ""}
          </button>
          <div class={styles.info}>
            <span
              class={
                props.habit.completedToday
                  ? `${styles.title} ${styles.titleDone}`
                  : styles.title
              }
            >
              {props.habit.name}
            </span>
            <div class={styles.metaRow}>
              <span class={styles.badge}>{props.habit.cadence}</span>
              <span class={`${styles.badge} ${styles.streakBadge}`}>
                {props.habit.streak}d streak
              </span>
              {props.habit.streak >= props.goalStreak ? (
                <span class={`${styles.badge} ${styles.goalBadge}`}>
                  Goal reached
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <div class={styles.actions}>
          <Link
            class={`${sharedStyles.button} ${styles.actionBtn}`}
            aria-label={`Edit ${props.habit.name}`}
            to={appRoutes.detail({ id: props.habit.id })}
          >
            Details
          </Link>
          {v.state === "confirming" ? (
            <span class={styles.actions}>
              <button
                class={`${sharedStyles.button} ${sharedStyles.buttonDanger} ${styles.actionBtn}`}
                type="button"
                disabled={props.busy}
                aria-label={`Confirm delete ${props.habit.name}`}
                onClick={() => {
                  emit("onDelete", { id: props.habit.id });
                  send("confirmDelete");
                }}
              >
                Confirm
              </button>
              <button
                class={`${sharedStyles.button} ${styles.actionBtn}`}
                type="button"
                disabled={props.busy}
                aria-label={`Cancel delete ${props.habit.name}`}
                onClick={() => send("cancelDelete")}
              >
                Cancel
              </button>
            </span>
          ) : (
            <button
              class={`${sharedStyles.button} ${sharedStyles.buttonDanger} ${styles.actionBtn}`}
              type="button"
              disabled={props.busy}
              aria-label={`Delete ${props.habit.name}`}
              onClick={() => send("requestDelete")}
            >
              Delete
            </button>
          )}
        </div>
      </li>
    );
  },
  examples: [
    {
      name: "emits onToggle when check-in button is clicked",
      props: {
        habit: {
          id: "1",
          name: "Morning walk",
          cadence: "daily",
          streak: 5,
          completedToday: false,
          notes: "",
        },
      },
      steps: [{ click: { role: "button", name: "Check in Morning walk" } }],
      expect: {
        state: "idle",
        emitted: [
          {
            event: "onToggle",
            payload: {
              id: "1",
              name: "Morning walk",
              cadence: "daily",
              streak: 5,
              completedToday: false,
              notes: "",
            },
          },
        ],
        a11y: [{ role: "link", name: "Edit Morning walk" }],
      },
    },
    {
      name: "requires confirmation before emitting onDelete",
      props: {
        habit: {
          id: "1",
          name: "Morning walk",
          cadence: "daily",
          streak: 8,
          completedToday: true,
          notes: "",
        },
        goalStreak: 7,
      },
      steps: [
        { click: { role: "button", name: "Delete Morning walk" } },
        { click: { role: "button", name: "Confirm delete Morning walk" } },
      ],
      expect: {
        state: "deleted",
        ctx: { confirmCount: 1 },
        emitted: [{ event: "onDelete", payload: { id: "1" } }],
      },
    },
    {
      name: "returns to idle when delete confirmation is cancelled",
      props: {
        habit: {
          id: "2",
          name: "Read 20 pages",
          cadence: "daily",
          streak: 2,
          completedToday: false,
          notes: "",
        },
      },
      steps: [
        { click: { role: "button", name: "Delete Read 20 pages" } },
        { click: { role: "button", name: "Cancel delete Read 20 pages" } },
      ],
      expect: {
        state: "idle",
        ctx: { confirmCount: 1 },
        a11y: [{ role: "button", name: "Delete Read 20 pages" }],
      },
    },
  ],
});
