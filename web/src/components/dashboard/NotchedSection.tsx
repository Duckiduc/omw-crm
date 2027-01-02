import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Matches rounded-[2rem], the radius every card uses.
const RADIUS = 32;
const CURVE = 36;
const NOTCH_DEPTH = 64;
/** What the title and the action each need beside the notch. */
const SIDE = 230;

/** A circular arc, so the corners match the ones CSS draws. */
const corner = (x: number, y: number) => `A${RADIUS} ${RADIUS} 0 0 1 ${x} ${y}`;

function outline(width: number, height: number, notchWidth: number): string {
  const left = (width - notchWidth) / 2;
  const right = left + notchWidth;
  return [
    `M0 ${RADIUS}${corner(RADIUS, 0)}`,
    `H${left - CURVE}C${left} 0 ${left} ${NOTCH_DEPTH} ${left + CURVE} ${NOTCH_DEPTH}`,
    `H${right - CURVE}C${right} ${NOTCH_DEPTH} ${right} 0 ${right + CURVE} 0`,
    `H${width - RADIUS}${corner(width, RADIUS)}`,
    `V${height - RADIUS}${corner(width - RADIUS, height)}`,
    `H${RADIUS}${corner(0, height - RADIUS)}Z`,
  ].join("");
}

/** A section with a strip in a cut-out of its top edge. Where there isn't
 *  enough width for that, the strip is a normal row under the title. */
export function NotchedSection({
  title,
  action,
  notch,
  notchWidth,
  children,
}: {
  title: string;
  action?: ReactNode;
  notch?: ReactNode;
  /** Width of the strip itself, in pixels. */
  notchWidth: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ width: el.offsetWidth, height: el.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const cutWidth = notchWidth + CURVE * 2;
  const cutOut = !!notch && size.width >= cutWidth + SIDE * 2;

  return (
    <section ref={ref} aria-label={title} className={cn("relative min-w-0 rounded-[2rem] p-5 md:p-7", !cutOut && "bg-panel")}>
      {cutOut && (
        <svg aria-hidden className="pointer-events-none absolute inset-0 size-full">
          <path d={outline(size.width, size.height, cutWidth)} fill="var(--panel)" />
        </svg>
      )}
      <div className="relative mb-5 flex min-h-9 flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {notch && (
        <div className={cutOut ? "absolute top-0 left-1/2 -translate-x-1/2" : "relative -mx-1 mb-4 overflow-x-auto p-1"}>{notch}</div>
      )}
      <div className="relative">{children}</div>
    </section>
  );
}
