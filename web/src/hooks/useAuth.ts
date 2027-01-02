import { useContext } from "react";
import { AuthContext } from "@/contexts/AuthContext";

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}

/** For pages that only exist once signed in. */
export function useUser() {
  const { user } = useAuth();
  if (!user) throw new Error("useUser must be used on a page that requires signing in");
  return user;
}
