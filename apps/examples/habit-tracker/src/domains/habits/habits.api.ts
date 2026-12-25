import { query, t } from "polyph";

export const CadenceSchema = t.enum(["daily", "weekly"]);

export const CadenceFilterSchema = t.enum(["all", "daily", "weekly"]);

export const HabitSchema = t.object({
  id: t.string(),
  name: t.string(),
  cadence: CadenceSchema,
  streak: t.int(),
  completedToday: t.boolean(),
  notes: t.string(),
});

export type Habit = t.infer<typeof HabitSchema>;

export const HabitChangesSchema = t.object({
  name: t.string({ min: 1 }),
  cadence: CadenceSchema,
  notes: t.string(),
});

export type HabitChanges = t.infer<typeof HabitChangesSchema>;

export const listHabits = query.read({
  args: t.object({
    cadence: t.default(CadenceFilterSchema, "all"),
    q: t.default(t.string(), ""),
  }),
  returns: t.array(HabitSchema),
  run: async ({ cadence, q }) => {
    const params = new URLSearchParams({ cadence, q });
    const res = await fetch(`/api/habits?${params.toString()}`);
    if (!res.ok) {
      throw new Error("Failed to load habits");
    }
    return res.json();
  },
});

export const getHabit = query.read({
  args: t.object({
    id: t.string(),
  }),
  returns: HabitSchema,
  run: async ({ id }) => {
    const res = await fetch(`/api/habits/${encodeURIComponent(id)}`);
    if (!res.ok) {
      throw new Error("Habit not found");
    }
    return res.json();
  },
});

export const createHabit = query.write({
  args: t.object({
    name: t.string(),
    cadence: t.default(CadenceSchema, "daily"),
  }),
  returns: HabitSchema,
  invalidates: [listHabits],
  run: async ({ name, cadence }) => {
    const res = await fetch("/api/habits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, cadence }),
    });
    if (!res.ok) {
      throw new Error("Failed to create habit");
    }
    return res.json();
  },
});

export const toggleHabitCheckIn = query.write({
  args: t.object({
    id: t.string(),
    completedToday: t.boolean(),
    cadence: t.default(CadenceFilterSchema, "all"),
    q: t.default(t.string(), ""),
  }),
  returns: HabitSchema,
  invalidates: [listHabits, { query: getHabit, args: ({ id }) => ({ id }) }],
  optimistic: {
    query: listHabits,
    args: ({ cadence, q }) => ({ cadence, q }),
    apply: (items, { id, completedToday }) =>
      items.map((item) => {
        if (item.id !== id) {
          return item;
        }
        const nextStreak = completedToday
          ? item.streak + 1
          : Math.max(0, item.streak - 1);
        return {
          ...item,
          completedToday,
          streak: nextStreak,
        };
      }),
  },
  run: async ({ id, completedToday }) => {
    const res = await fetch(`/api/habits/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completedToday }),
    });
    if (!res.ok) {
      throw new Error("Failed to update check-in");
    }
    return res.json();
  },
});

export const updateHabit = query.write({
  args: t.object({
    id: t.string(),
    name: t.string(),
    cadence: CadenceSchema,
    notes: t.string(),
  }),
  returns: HabitSchema,
  invalidates: [listHabits, { query: getHabit, args: ({ id }) => ({ id }) }],
  run: async ({ id, name, cadence, notes }) => {
    const res = await fetch(`/api/habits/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, cadence, notes }),
    });
    if (!res.ok) {
      throw new Error("Failed to update habit");
    }
    return res.json();
  },
});

export const deleteHabit = query.write({
  args: t.object({
    id: t.string(),
    cadence: t.default(CadenceFilterSchema, "all"),
    q: t.default(t.string(), ""),
  }),
  returns: t.object({
    deletedId: t.string(),
  }),
  invalidates: [listHabits],
  optimistic: {
    query: listHabits,
    args: ({ cadence, q }) => ({ cadence, q }),
    apply: (items, { id }) => items.filter((item) => item.id !== id),
  },
  run: async ({ id }) => {
    const res = await fetch(`/api/habits/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      throw new Error("Failed to delete habit");
    }
    return res.json();
  },
});
