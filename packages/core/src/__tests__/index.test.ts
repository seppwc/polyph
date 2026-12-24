import { describe, expect, it } from "vitest";
import {
  Boundary,
  Each,
  Link,
  Outlet,
  Router,
  Scope,
  component,
  createQueryCache,
  createRouter,
  flush,
  flushSync,
  machine,
  mount,
  query,
  route,
  routes,
  store,
  t,
  useRoute,
  useRouter,
  version,
} from "../index";

describe("polyph public exports", () => {
  it("exports a non-empty package version string", () => {
    expect(typeof version).toBe("string");
    expect(version.length).toBeGreaterThan(0);
  });

  it("exports core runtime, primitives, and re-exported builder APIs", () => {
    expect(component).toBeTypeOf("function");
    expect(mount).toBeTypeOf("function");
    expect(store).toBeTypeOf("function");
    expect(Scope).toBeTypeOf("function");
    expect(Each).toBeTypeOf("function");
    expect(Boundary).toBeTypeOf("function");
    expect(Router).toBeTypeOf("function");
    expect(Link).toBeTypeOf("function");
    expect(Outlet).toBeTypeOf("function");
    expect(useRouter).toBeTypeOf("function");
    expect(useRoute).toBeTypeOf("function");
    expect(query).toBeTypeOf("function");
    expect(flush).toBeTypeOf("function");
    expect(flushSync).toBeTypeOf("function");
    expect(t).toBeDefined();
    expect(machine).toBeTypeOf("function");
    expect(query.read).toBeTypeOf("function");
    expect(query.write).toBeTypeOf("function");
    expect(createQueryCache).toBeTypeOf("function");
    expect(createRouter).toBeTypeOf("function");
    expect(route).toBeTypeOf("function");
    expect(routes).toBeTypeOf("function");
  });
});
