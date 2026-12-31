import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function PanelAction({
  icon: Icon,
  label,
  to,
  state,
}: {
  icon: LucideIcon;
  label: string;
  to: string;
  state?: unknown;
}) {
  return (
    <Link
      to={to}
      state={state}
      aria-label={label}
      title={label}
      className="border-foreground/25 hover:bg-tile focus-visible:ring-ring/50 flex size-11 items-center justify-center rounded-full border transition-colors outline-none focus-visible:ring-3"
    >
      <Icon className="size-4" />
    </Link>
  );
}

// Matches rounded-[2rem], the radius every card uses.
const RADIUS = 32;
const CURVE = 36;
const NOTCH_DEPTH = 64;
const NOTCH_MIN_WIDTH = 960;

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

/** Panel with an optional strip that sits in a cut-out of its top edge on wide
 *  screens, and falls back to a normal row on narrow ones. */
export function Panel({
  title,
  actions,
  notch,
  notchWidth = 0,
  className,
  children,
}: {
  title: string;
  actions?: ReactNode;
  notch?: ReactNode;
  notchWidth?: number;
  className?: string;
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

  const cutOut = !!notch && size.width >= NOTCH_MIN_WIDTH;

  return (
    <section
      ref={ref}
      className={cn("relative min-w-0 rounded-[2rem] p-5 md:p-7", !cutOut && "bg-panel", className)}
    >
      {cutOut && (
        <svg aria-hidden className="absolute inset-0 size-full" width={size.width} height={size.height}>
          <path d={outline(size.width, size.height, notchWidth + CURVE * 2)} fill="var(--panel)" />
        </svg>
      )}
      {cutOut && <div className="absolute top-0 left-1/2 -translate-x-1/2">{notch}</div>}
      <div className="relative">
        <div className="mb-5 flex min-h-11 items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <div className="flex shrink-0 gap-1.5">{actions}</div>
        </div>
        {notch && !cutOut && <div className="mb-4 overflow-x-auto pb-1">{notch}</div>}
        {children}
      </div>
    </section>
  );
}
