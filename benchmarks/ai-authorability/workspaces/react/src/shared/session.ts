import { createContext, useContext } from "react";

export interface SessionState {
  status: "guest" | "authenticated";
  userId: string | null;
  email: string | null;
  token: string | null;
}

export const initialSessionState: SessionState = {
  status: "guest",
  userId: null,
  email: null,
  token: null,
};

export interface SessionContextValue {
  session: SessionState;
  login: (payload: { userId: string; email: string; token: string }) => void;
  logout: () => void;
}

export const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside SessionContext.Provider");
  }
  return ctx;
}
