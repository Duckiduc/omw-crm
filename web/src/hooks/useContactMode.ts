import { useContext } from "react";
import { ContactModeContext } from "@/contexts/ContactModeContext";
import { useAuth } from "@/hooks/useAuth";

/** Always professional while the administrator hasn't turned personal mode on. */
export function useContactMode() {
  const context = useContext(ContactModeContext);
  if (!context) throw new Error("useContactMode must be used within a ContactModeProvider");
  const available = useAuth().user?.workspace.personalMode ?? false;
  return { ...context, available, mode: available ? context.mode : ("professional" as const) };
}
