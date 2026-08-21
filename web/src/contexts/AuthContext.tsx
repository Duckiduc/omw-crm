import { createContext, useEffect, useReducer, type ReactNode } from "react";
import { authApi, type LoginPayload, type RegisterPayload } from "@/lib/api/auth";
import type { User } from "@/lib/types/user";

interface AuthState {
  user: User | null;
  isLoading: boolean;
  error: string | null;
}

type AuthAction =
  | { type: "AUTH_START" }
  | { type: "AUTH_SUCCESS"; user: User }
  | { type: "AUTH_ERROR"; error: string }
  | { type: "AUTH_LOGOUT" }
  | { type: "CLEAR_ERROR" };

function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case "AUTH_START":
      return { ...state, isLoading: true, error: null };
    case "AUTH_SUCCESS":
      return { user: action.user, isLoading: false, error: null };
    case "AUTH_ERROR":
      return { user: null, isLoading: false, error: action.error };
    case "AUTH_LOGOUT":
      return { user: null, isLoading: false, error: null };
    case "CLEAR_ERROR":
      return { ...state, error: null };
  }
}

export interface AuthContextValue extends AuthState {
  login: (payload: LoginPayload) => Promise<boolean>;
  register: (payload: RegisterPayload) => Promise<boolean>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, {
    user: null,
    isLoading: true,
    error: null,
  });

  useEffect(() => {
    authApi.getCurrentUser().then((res) => {
      if (res.data) {
        dispatch({ type: "AUTH_SUCCESS", user: res.data.user });
      } else {
        dispatch({ type: "AUTH_LOGOUT" });
      }
    });
  }, []);

  async function login(payload: LoginPayload): Promise<boolean> {
    dispatch({ type: "AUTH_START" });
    const res = await authApi.login(payload);
    if (res.data) {
      dispatch({ type: "AUTH_SUCCESS", user: res.data.user });
      return true;
    }
    dispatch({ type: "AUTH_ERROR", error: res.error ?? "Login failed" });
    return false;
  }

  async function register(payload: RegisterPayload): Promise<boolean> {
    dispatch({ type: "AUTH_START" });
    const res = await authApi.register(payload);
    if (res.data) {
      dispatch({ type: "AUTH_SUCCESS", user: res.data.user });
      return true;
    }
    dispatch({ type: "AUTH_ERROR", error: res.error ?? "Registration failed" });
    return false;
  }

  async function logout(): Promise<void> {
    await authApi.logout();
    dispatch({ type: "AUTH_LOGOUT" });
  }

  function clearError(): void {
    dispatch({ type: "CLEAR_ERROR" });
  }

  return (
    <AuthContext.Provider value={{ ...state, login, register, logout, clearError }}>
      {children}
    </AuthContext.Provider>
  );
}
