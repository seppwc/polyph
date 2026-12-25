import type { RawStringRecord } from "@polyph/schema";

export function joinRoutePaths(parentPath: string, childPath: string): string {
  if (childPath === "*") {
    return "*";
  }
  const normalizedParent =
    parentPath === "/" ? "" : parentPath.replace(/\/+$/, "");
  const normalizedChild =
    childPath === "/" || childPath === ""
      ? ""
      : childPath.startsWith("/")
        ? childPath
        : `/${childPath}`;
  const joined = `${normalizedParent}${normalizedChild}`;
  return joined === "" ? "/" : joined;
}

export function buildSearchString(search: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [key, val] of Object.entries(search)) {
    if (val === undefined || val === null) continue;
    for (const item of Array.isArray(val) ? val : [val]) {
      sp.append(key, String(item));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : "";
}

export function parseUrlParts(rawUrl: string): {
  readonly pathname: string;
  readonly rawSearch: RawStringRecord;
  readonly searchString: string;
} {
  const qIndex = rawUrl.indexOf("?");
  const rawPathname = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
  const searchString = qIndex === -1 ? "" : rawUrl.slice(qIndex);
  const pathname =
    rawPathname === ""
      ? "/"
      : rawPathname.startsWith("/")
        ? rawPathname
        : `/${rawPathname}`;

  const rawSearch: Record<string, string | string[]> = {};
  if (searchString.length > 1) {
    const sp = new URLSearchParams(searchString.slice(1));
    for (const key of new Set(sp.keys())) {
      const values = sp.getAll(key);
      rawSearch[key] = values.length === 1 ? values[0]! : values;
    }
  }
  return { pathname, rawSearch, searchString };
}
