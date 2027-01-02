import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Search, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

const SELECTED = "data-pressed:bg-primary data-pressed:text-primary-foreground";

export function SearchField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="text-muted-foreground absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        placeholder={label}
        className="bg-tile h-10 pl-10"
      />
    </div>
  );
}

export interface FilterOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

// Base UI treats an empty toggle value as missing, so "" (no filter) needs a stand-in.
const NO_FILTER = "__all";

/** Single-choice row of pills. One option is always selected; use "" for "no filter". */
export function FilterPills<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: FilterOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="-mx-1 max-w-full p-1">
      <ToggleGroup
        aria-label={label}
        value={[value || NO_FILTER]}
        onValueChange={(values: string[]) =>
          values.length > 0 && onChange((values[0] === NO_FILTER ? "" : values[0]) as T)
        }
        className="w-auto flex-wrap gap-1.5"
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value || NO_FILTER}
            className={cn("bg-panel hover:bg-tile h-9 rounded-full px-4", SELECTED)}
          >
            {option.label}
            {option.count !== undefined && <span className="text-xs tabular-nums opacity-70">{option.count}</span>}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

export interface ViewOption<T extends string> {
  value: T;
  label: string;
  icon: LucideIcon;
}

export function ViewToggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: ViewOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { t } = useTranslation();
  return (
    <ToggleGroup
      aria-label={t("common.view")}
      value={[value]}
      onValueChange={(values: string[]) => values.length > 0 && onChange(values[0] as T)}
      className="bg-tile gap-0.5 rounded-full p-1"
    >
      {options.map(({ value: option, label, icon: Icon }) => (
        <ToggleGroupItem
          key={option}
          value={option}
          aria-label={label}
          title={label}
          className={cn("text-muted-foreground rounded-full px-2.5", SELECTED)}
        >
          <Icon className="size-4" />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** Remembers which view someone prefers on a page. */
export function useStoredView<T extends string>(key: string, views: readonly T[]): [T, (view: T) => void] {
  const storageKey = `omw-crm.view.${key}`;
  const [view, setView] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      return views.find((v) => v === stored) ?? views[0];
    } catch {
      return views[0];
    }
  });
  function update(next: T) {
    setView(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // Storage unavailable (private browsing, etc.): the choice just won't persist.
    }
  }
  return [view, update];
}

export function Pager({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  const { t } = useTranslation();
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={t("common.pages")} className="flex items-center justify-center gap-3">
      <Button variant="outline" size="icon" aria-label={t("common.previousPage")} disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft />
      </Button>
      <span className="text-muted-foreground text-sm tabular-nums">
        {t("common.pageOf", { page, total: totalPages })}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label={t("common.nextPage")}
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight />
      </Button>
    </nav>
  );
}
