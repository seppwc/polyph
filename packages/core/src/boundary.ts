import { ErrorBoundary, Suspense, type JSX } from "solid-js";

export interface BoundaryProps {
  readonly fallback:
    | JSX.Element
    | ((error: Error, reset: () => void) => JSX.Element);
  readonly loading?: JSX.Element;
  readonly children: JSX.Element;
}

function normalizeError(err: unknown): Error {
  if (err instanceof Error) {
    return err;
  }
  return new Error(typeof err === "string" ? err : String(err));
}

export function Boundary(props: BoundaryProps): JSX.Element {
  const renderContent = (): JSX.Element => {
    if (props.loading !== undefined) {
      return Suspense({
        fallback: props.loading,
        get children() {
          return props.children;
        },
      });
    }
    return props.children;
  };

  return ErrorBoundary({
    fallback: (err, reset) => {
      const normalized = normalizeError(err);
      if (typeof props.fallback === "function") {
        return props.fallback(normalized, reset);
      }
      return props.fallback;
    },
    get children() {
      return renderContent();
    },
  });
}
