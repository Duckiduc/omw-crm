import { useContext } from "react";
import { ContactModeContext } from "@/contexts/ContactModeContext";

export function useContactMode() {
  const context = useContext(ContactModeContext);
  if (!context) {
    throw new Error("useContactMode must be used within a ContactModeProvider");
  }
  return context;
}
