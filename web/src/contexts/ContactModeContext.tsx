import { createContext, useReducer, type ReactNode } from "react";

export type ContactMode = "personal" | "professional";

const STORAGE_KEY = "omw-crm.contact-mode";

function readStoredMode(): ContactMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "personal" ? "personal" : "professional";
  } catch {
    return "professional";
  }
}

function writeStoredMode(mode: ContactMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // localStorage unavailable (private browsing, etc.) - mode just won't persist.
  }
}

type ContactModeAction = { type: "SET_MODE"; mode: ContactMode };

function contactModeReducer(_state: ContactMode, action: ContactModeAction): ContactMode {
  switch (action.type) {
    case "SET_MODE":
      return action.mode;
  }
}

export interface ContactModeContextValue {
  mode: ContactMode;
  setMode: (mode: ContactMode) => void;
  toggleMode: () => void;
}

export const ContactModeContext = createContext<ContactModeContextValue | undefined>(undefined);

export function ContactModeProvider({ children }: { children: ReactNode }) {
  const [mode, dispatch] = useReducer(contactModeReducer, undefined, readStoredMode);

  function setMode(next: ContactMode): void {
    writeStoredMode(next);
    dispatch({ type: "SET_MODE", mode: next });
  }

  function toggleMode(): void {
    setMode(mode === "personal" ? "professional" : "personal");
  }

  return (
    <ContactModeContext.Provider value={{ mode, setMode, toggleMode }}>
      {children}
    </ContactModeContext.Provider>
  );
}
