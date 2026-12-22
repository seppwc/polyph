export function splitPathSegments(pathname: string): string[] {
  const clean = pathname.replace(/^\/+|\/+$/g, "");
  if (clean === "") return [];
  return clean.split("/");
}

export type PatternMatchResult =
  | {
      readonly matched: true;
      readonly params: Record<string, string>;
      readonly score: number;
    }
  | { readonly matched: false };

export class RoutePattern {
  readonly pattern: string;
  private readonly segments: ReadonlyArray<string>;
  private readonly isWildcard: boolean;

  constructor(pattern: string) {
    this.pattern = pattern;
    this.isWildcard = pattern === "*";
    this.segments = this.isWildcard ? [] : splitPathSegments(pattern);
  }

  match(pathname: string): PatternMatchResult {
    if (this.isWildcard) {
      return { matched: false };
    }
    const pathSegs = splitPathSegments(pathname);
    if (this.segments.length !== pathSegs.length) {
      return { matched: false };
    }

    const params: Record<string, string> = {};
    let score = 0;

    for (let i = 0; i < this.segments.length; i += 1) {
      const pSeg = this.segments[i]!;
      const uSeg = pathSegs[i]!;
      if (pSeg.startsWith(":")) {
        const key = pSeg.slice(1);
        params[key] = decodeURIComponent(uSeg);
        score += 1;
      } else if (pSeg === uSeg) {
        score += 10;
      } else {
        return { matched: false };
      }
    }

    return { matched: true, params, score };
  }

  format(params: Record<string, unknown>): string {
    if (this.isWildcard) {
      return "/404";
    }
    if (this.segments.length === 0) {
      return "/";
    }
    const resolved = this.segments.map((seg) => {
      if (seg.startsWith(":")) {
        const key = seg.slice(1);
        const val = params[key];
        if (val === undefined || val === null) {
          throw new Error(
            `Missing required route param ":${key}" for pattern "${this.pattern}".`,
          );
        }
        return encodeURIComponent(String(val));
      }
      return seg;
    });
    return `/${resolved.join("/")}`;
  }
}
