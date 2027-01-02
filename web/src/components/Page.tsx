import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText, type Loaded } from "@/hooks/useData";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PageHeader({ over, title, children }: { over?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <title>{`${title} · omwcrm`}</title>
      <div className="min-w-0">
        {over && <div className="text-muted-foreground mb-1 text-sm">{over}</div>}
        <h1 className="text-3xl font-bold tracking-tight text-balance break-words md:text-4xl">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Section({
  title,
  count,
  action,
  children,
  className,
}: {
  title?: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={title} className={cn("bg-panel min-w-0 rounded-[2rem] p-5 md:p-7", className)}>
      {(title || action) && (
        <div className="mb-4 flex min-h-7 flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">
            {title}
            {count !== undefined && <span className="text-muted-foreground ml-2 text-base font-normal">{formatCount(count)}</span>}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="text-muted-foreground grid justify-items-center gap-4 px-4 py-10 text-center text-sm">
      <p className="max-w-md text-balance">{children}</p>
      {action && <div className="flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

/** Shows the content once it has loaded, a placeholder before, and a way out when loading failed. */
export function DataState<T>({
  load,
  children,
  rows = 4,
}: {
  load: Loaded<T>;
  children: (data: T) => ReactNode;
  rows?: number;
}) {
  const { t } = useTranslation();
  if (load.data !== null) return children(load.data);
  if (load.error) {
    return (
      <div role="alert">
        <EmptyState
          action={
            <Button variant="outline" onClick={load.reload}>
              {t("common.tryAgain")}
            </Button>
          }
        >
          {errorText(load.error)}
        </EmptyState>
      </div>
    );
  }
  return (
    <div role="status" aria-label={t("common.loading")} className="grid gap-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="bg-tile h-14 rounded-2xl" />
      ))}
    </div>
  );
}

/** Label and value pairs. Empty values are left out. */
export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  const shown = items.filter(([, value]) => value !== null && value !== undefined && value !== "" && value !== false);
  return (
    <dl className="grid gap-3 text-sm">
      {shown.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[8rem_1fr] gap-3">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One of the key figures or facts at the top of a page. */
export function Tile({ label, children, detail }: { label: string; children: ReactNode; detail?: ReactNode }) {
  return (
    <div className="bg-tile min-w-0 rounded-[1.5rem] p-4">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="mt-1 truncate text-base font-semibold">{children}</div>
      {detail && <div className="text-muted-foreground mt-0.5 truncate text-xs">{detail}</div>}
    </div>
  );
}
