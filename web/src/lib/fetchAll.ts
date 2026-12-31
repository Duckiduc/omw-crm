import type { ApiResponse } from "@/lib/api/client";
import type { Pagination } from "@/lib/types/pagination";

/** Largest page size the API accepts. */
export const MAX_PAGE_SIZE = 100;

/** Walks every page of a paginated endpoint. Throws if any page fails, so
 *  callers never show totals computed from partial data. */
export async function fetchAll<R extends { pagination: Pagination }, T>(
  loadPage: (page: number) => Promise<ApiResponse<R>>,
  pick: (response: R) => T[],
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const res = await loadPage(page);
    if (!res.data) throw new Error(res.error ?? "Failed to load data");
    items.push(...pick(res.data));
    if (!res.data.pagination.hasNext) return items;
  }
}
