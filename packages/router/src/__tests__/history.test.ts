import { describe, expect, it } from "vitest";
import { createMemoryHistory } from "../history/memory-history";

describe("createMemoryHistory", () => {
  it("defaults initial location to root when omitted", () => {
    const history = createMemoryHistory();

    expect(history.location).toBe("/");
  });

  it("replaces the current entry without growing the history stack", () => {
    const history = createMemoryHistory("/a");
    history.push("/b");

    history.replace("/c");
    history.back();

    expect(history.location).toBe("/a");
  });

  it("truncates forward entries when pushing after back()", () => {
    const history = createMemoryHistory("/a");
    history.push("/b");
    history.back();

    history.push("/c");
    history.back();

    expect(history.location).toBe("/a");
  });

  it("does not notify listeners when back() is called at index 0", () => {
    const history = createMemoryHistory("/a");
    const visited: string[] = [];
    history.listen((path) => visited.push(path));

    history.back();

    expect(history.location).toBe("/a");
    expect(visited).toEqual([]);
  });

  it("notifies listeners on back() until unsubscribed", () => {
    const history = createMemoryHistory("/a");
    history.push("/b");
    history.push("/c");
    const visited: string[] = [];
    const unsubscribe = history.listen((path) => visited.push(path));

    history.back();
    unsubscribe();
    history.back();

    expect(visited).toEqual(["/b"]);
    expect(history.location).toBe("/a");
  });
});
