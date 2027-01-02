import { useSearchParams } from "react-router-dom";

/** A list's filters, kept in the address so that going back finds them again. */
export function useFilters<T extends Record<string, string>>(defaults: T) {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, params.get(key) ?? value]),
  ) as T;
  const page = Math.max(1, Number(params.get("page")) || 1);

  function set(changes: Partial<T> | { page: number }) {
    setParams(
      (current) => {
        // Any other change goes back to the first page.
        current.delete("page");
        for (const [key, value] of Object.entries(changes)) {
          if (value === (key === "page" ? 1 : defaults[key])) current.delete(key);
          else current.set(key, String(value));
        }
        return current;
      },
      { replace: true },
    );
  }
  return { filters, page, set };
}
