import { useEffect, useRef } from "react";

/** On a phone a row of tabs scrolls sideways: brings the current one into view. */
export function useActiveInView(current: string) {
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const active = row.current?.querySelector<HTMLElement>("[aria-current=page]");
    // Not scrollIntoView, which would also move the page.
    if (row.current && active) row.current.scrollLeft = active.offsetLeft - row.current.offsetLeft - (row.current.clientWidth - active.offsetWidth) / 2;
  }, [current]);
  return row;
}
