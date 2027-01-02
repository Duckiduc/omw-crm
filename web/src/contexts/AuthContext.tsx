import { createContext, useEffect, useState, type ReactNode } from "react";
import { api, setSessionEndHandler } from "@/lib/api";
import i18n from "@/lib/i18n";
import type { User } from "@/lib/types";

export interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  /** Nobody has an account yet, so the setup page comes first. */
  setup: { needed: boolean; codeRequired: boolean } | null;
  /** Called with what the server returns after signing in or changing one's own account. */
  setUser: (user: User) => void;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, storeUser] = useState<User | null>(null);
  const [setup, setSetup] = useState<AuthContextValue["setup"]>(null);
  const [isLoading, setIsLoading] = useState(true);

  function setUser(next: User) {
    i18n.changeLanguage(next.language ?? next.workspace.language);
    setSetup(null);
    storeUser(next);
  }

  useEffect(() => {
    setSessionEndHandler(() => storeUser(null));
    api.get<{ user: User }>("/auth/me").then(
      (res) => setUser(res.user),
      async () => setSetup(await api.get<AuthContextValue["setup"]>("/setup").catch(() => null)),
    ).finally(() => setIsLoading(false));
  }, []);

  async function logout() {
    await api.post("/auth/logout").catch(() => {});
    storeUser(null);
  }

  return <AuthContext.Provider value={{ user, isLoading, setup, setUser, logout }}>{children}</AuthContext.Provider>;
}
