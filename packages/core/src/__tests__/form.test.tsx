import { afterEach, describe, expect, it, vi } from "vitest";
import { component, flushSync, mount, t, type MountedApp } from "../index";

const SignUp = t.object({
  email: t.email(),
  age: t.int({ min: 18 }),
  plan: t.default(t.enum(["free", "pro"]), "free"),
  referrer: t.optional(t.string({ min: 3 })),
  terms: t.boolean(),
});

describe("form", () => {
  let app: MountedApp | undefined;

  afterEach(() => {
    app?.unmount();
    app = undefined;
  });

  it("sends the parsed values when they are valid", () => {
    app = mountSignUp();

    type("email", "ada@example.com");
    type("age", "36");
    field("terms").click();
    submit();

    expect(app.snapshot()).toMatchObject({
      state: "saving",
      ctx: { sent: { email: "ada@example.com", age: 36, plan: "free", terms: true } },
    });
  });

  it("shows every error on submit and focuses the first invalid field", () => {
    app = mountSignUp();

    type("age", "3");
    submit();

    expect(app.snapshot().state).toBe("editing");
    expect(app.snapshot().components[0]!.form?.errors).toEqual({
      email: "Enter a valid email address",
      age: "Must be at least 18",
    });
    expect(document.activeElement).toBe(field("email"));
  });

  it("shows a field's error only after it was edited and left", () => {
    app = mountSignUp();

    type("email", "ada");
    const whileEditing = message("email").hidden;
    field("email").dispatchEvent(new Event("blur"));
    flushSync();

    expect(whileEditing).toBe(true);
    expect(message("email").textContent).toBe("Enter a valid email address");
    expect(field("email").getAttribute("aria-invalid")).toBe("true");
    expect(field("email").getAttribute("aria-describedby")).toBe(message("email").id);
  });

  it("keeps the layout still while a button is being clicked", async () => {
    app = mountSignUp();
    type("email", "ada");

    press(app.container.querySelector("button")!);
    field("email").dispatchEvent(new Event("blur"));
    flushSync();
    const whilePressed = message("email").hidden;
    release();

    expect(whilePressed).toBe(true);
    await vi.waitFor(() => expect(message("email").hidden).toBe(false));
  });

  it("shows the error at once when a select is opened, which may never report the release", () => {
    app = mountSignUp();
    type("email", "ada");

    press(field("plan"));
    field("email").dispatchEvent(new Event("blur"));
    flushSync();

    expect(message("email").hidden).toBe(false);
  });

  it("shows no error when the click resets the form", async () => {
    app = mountSignUp();
    type("email", "ada");

    press(app.container.querySelector("button")!);
    field("email").dispatchEvent(new Event("blur"));
    type("email", "");
    release();
    await new Promise((resolve) => setTimeout(resolve));

    expect(message("email").hidden).toBe(true);
  });

  it("says that an empty field is required", () => {
    app = mountSignUp();

    submit();

    expect(message("age").textContent).toBe("Required");
  });

  it("clears an error as soon as the value is valid", () => {
    app = mountSignUp();
    submit();

    type("email", "ada@example.com");

    expect(message("email").hidden).toBe(true);
  });

  it("starts from initial values and tracks changes to them", () => {
    app = mountSignUp({ age: 40 });
    const start = field("age").value;

    type("age", "41");
    const afterEdit = isDirty();
    type("age", "40");

    expect([start, afterEdit, isDirty()]).toEqual(["40", true, false]);
  });

  it("resets on entering the resetOn state", () => {
    app = mountSignUp({ age: 40, email: "ada@example.com" });
    type("age", "50");
    submit();

    app.send("saved");
    flushSync();

    expect(field("age").value).toBe("40");
  });

  it("rejects an event without fields", () => {
    const Broken = component("Broken", {
      initial: "idle",
      events: { save: null },
      states: { idle: { on: { save: {} } } },
      form: { submit: "save" },
      view: () => <p />,
    });

    expect(() => mount(() => <Broken />)).toThrow("events.save has no payload schema");
  });

  it("types field names", () => {
    const Typed = component("Typed", {
      initial: "idle",
      events: { save: t.object({ name: t.string() }) },
      states: { idle: { on: { save: {} } } },
      form: { submit: "save" },
      // @ts-expect-error "nme" is not a field
      view: ({ form }) => <input {...form.field("nme")} />,
    });

    app = mount(() => <Typed />);

    expect(field("nme").value).toBe("");
  });

  function mountSignUp(initial: { age?: number; email?: string } = {}): MountedApp {
    const Page = component("SignUpPage", {
      initial: "editing",
      ctx: { sent: null as t.infer<typeof SignUp> | null },
      events: { signUp: SignUp, saved: null },
      states: {
        editing: {
          on: { signUp: { to: "saving", assign: (_, env) => ({ sent: env.event }) } },
        },
        saving: { on: { saved: { to: "editing" } } },
      },
      form: { submit: "signUp", initial, resetOn: "editing" },
      view: ({ form }) => (
        <form {...form.props} data-dirty={String(form.isDirty)}>
          <input aria-label="Email" {...form.field("email")} />
          <p {...form.errorProps("email")} />
          <input aria-label="Age" {...form.field("age")} />
          <p {...form.errorProps("age")} />
          <input aria-label="Referrer" {...form.field("referrer")} />
          <select aria-label="Plan" {...form.field("plan")}>
            <option>free</option>
            <option>pro</option>
          </select>
          <input type="checkbox" aria-label="Terms" {...form.field("terms")} />
          <button>Sign up</button>
        </form>
      ),
    });
    return mount(() => <Page />, { target: document.body });
  }

  function field(name: string): HTMLInputElement {
    return app!.container.querySelector(`[name="${name}"]`)!;
  }

  function message(name: string): HTMLElement {
    return app!.container.querySelector(`[id$="-${name}-error"]`)!;
  }

  function isDirty(): boolean {
    return app!.container.querySelector("form")!.dataset.dirty === "true";
  }

  function type(name: string, value: string): void {
    field(name).value = value;
    field(name).dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
  }

  function press(element: Element): void {
    element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  }

  function release(): void {
    document.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
  }

  function submit(): void {
    app!.container.querySelector("button")!.click();
    flushSync();
  }
});
