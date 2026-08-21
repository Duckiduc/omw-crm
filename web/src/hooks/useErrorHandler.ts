import { useCallback } from "react";
import { useToast } from "@/hooks/useToast";

export function useErrorHandler() {
  const { showToast } = useToast();

  return useCallback(
    (error: unknown, fallbackMessage = "Something went wrong") => {
      const message = error instanceof Error ? error.message : String(error ?? fallbackMessage);
      showToast(message || fallbackMessage, "error");
    },
    [showToast],
  );
}
