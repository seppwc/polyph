import { type FormEvent, useCallback, useContext, useState } from "react";
import {
  QueryClient,
  QueryClientContext,
  QueryClientProvider,
  useMutation,
} from "@tanstack/react-query";
import { loginUser } from "../../shared/api";
import {
  SessionContext,
  type SessionState,
  initialSessionState,
  useSession,
} from "../../shared/session";
import styles from "./GuardedApp.module.css";

export interface GuardedAppProps {
  initialPath?: string;
}

function resolveRoute(path: string, status: SessionState["status"]): string {
  if (path === "/") {
    return status === "authenticated" ? "/dashboard" : "/login";
  }
  if (path === "/dashboard" && status !== "authenticated") {
    return "/login";
  }
  return path;
}

function GuardedAppInner({ initialPath = "/" }: GuardedAppProps) {
  const { session, login, logout } = useSession();
  const [path, setPath] = useState(initialPath);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const loginMutation = useMutation({
    mutationFn: loginUser,
    onSuccess: (payload) => {
      login(payload);
      setPath("/dashboard");
    },
  });

  const activeRoute = resolveRoute(path, session.status);

  const handleLoginSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loginMutation.isPending) {
      return;
    }
    loginMutation.mutate({ email, password });
  };

  if (activeRoute === "/login") {
    const errorMessage =
      loginMutation.isError && loginMutation.error instanceof Error
        ? loginMutation.error.message
        : loginMutation.isError
          ? "Invalid email or password"
          : null;

    return (
      <div className={styles.container}>
        <h1 className={styles.heading}>Sign in</h1>
        <form className={styles.form} onSubmit={handleLoginSubmit}>
          <input
            type="email"
            aria-label="Email"
            className={styles.input}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <input
            type="password"
            aria-label="Password"
            className={styles.input}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {errorMessage && (
            <div role="alert" className={styles.error}>
              {errorMessage}
            </div>
          )}
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={loginMutation.isPending}
          >
            Sign in
          </button>
        </form>
      </div>
    );
  }

  if (activeRoute === "/dashboard") {
    return (
      <div className={styles.container}>
        <h1 className={styles.heading}>Dashboard</h1>
        <p className={styles.email}>{session.email}</p>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => {
            logout();
            setPath("/login");
          }}
        >
          Log out
        </button>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <h1 className={styles.heading}>Page not found</h1>
    </div>
  );
}

function LocalSessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SessionState>(initialSessionState);

  const login = useCallback(
    (payload: { userId: string; email: string; token: string }) => {
      setSession({
        status: "authenticated",
        userId: payload.userId,
        email: payload.email,
        token: payload.token,
      });
    },
    [],
  );

  const logout = useCallback(() => {
    setSession(initialSessionState);
  }, []);

  return (
    <SessionContext.Provider value={{ session, login, logout }}>
      {children}
    </SessionContext.Provider>
  );
}

export function GuardedApp(props: GuardedAppProps) {
  const existingSession = useContext(SessionContext);
  const existingClient = useContext(QueryClientContext);
  const [fallbackClient] = useState(() => new QueryClient());

  const content = existingSession ? (
    <GuardedAppInner {...props} />
  ) : (
    <LocalSessionProvider>
      <GuardedAppInner {...props} />
    </LocalSessionProvider>
  );

  if (existingClient) {
    return content;
  }

  return (
    <QueryClientProvider client={fallbackClient}>{content}</QueryClientProvider>
  );
}
