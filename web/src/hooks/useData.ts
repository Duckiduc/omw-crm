import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { ApiError, api, type Query } from "@/lib/api";
import i18n from "@/lib/i18n";

// Every saved change moves this on, and everything on screen reloads.
let version = 0;
const listeners = new Set<() => void>();
export function refreshAll(): void {
  version++;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function errorText(error: unknown): string {
  const code = error instanceof ApiError ? error.code : "server_error";
  const key = `errors.${code}`;
  return i18n.t((i18n.exists(key) ? key : "errors.server_error") as "errors.server_error");
}

export interface Loaded<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/** Loads from the API, and again after every saved change. A null path loads nothing.
 *  Keeps showing the previous answer meanwhile, unless `path` is a different one. */
export function useLoad<T>(path: string | null, query?: Query): Loaded<T> {
  const current = useSyncExternalStore(subscribe, () => version);
  const [attempt, reload] = useReducer((n: number) => n + 1, 0);
  const [state, setState] = useState<{ path: string | null; data: T | null; error: unknown; loading: boolean }>({
    path,
    data: null,
    error: null,
    loading: path !== null,
  });
  const queryKey = JSON.stringify(query ?? {});

  useEffect(() => {
    if (path === null) return;
    let outdated = false;
    setState((s) => ({ path, data: s.path === path ? s.data : null, error: null, loading: true }));
    api.get<T>(path, JSON.parse(queryKey)).then(
      (data) => !outdated && setState({ path, data, error: null, loading: false }),
      (error) => !outdated && setState((s) => ({ ...s, error, loading: false })),
    );
    return () => {
      outdated = true;
    };
  }, [path, queryKey, current, attempt]);

  const fresh = state.path === path;
  return { data: fresh ? state.data : null, error: fresh ? state.error : null, loading: !fresh || state.loading, reload };
}

/** Runs a change, says how it went and reloads the screen. Returns undefined when it failed. */
export function useAction() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = useCallback(
    async <T>(change: () => Promise<T>, done?: string | ((result: T) => string)): Promise<T | undefined> => {
      // A double click must not save twice.
      if (running.current) return undefined;
      running.current = true;
      setBusy(true);
      try {
        const result = await change();
        toast.success(typeof done === "function" ? done(result) : (done ?? t("common.saved")));
        refreshAll();
        return result;
      } catch (error) {
        toast.error(errorText(error));
        return undefined;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [t],
  );
  return { run, busy };
}

/** The value, once it has stopped changing for a moment. */
export function useDebounced<T>(value: T, delay = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
