import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Building2, CircleDollarSign, Search, UserRound, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { errorText, useDebounced, useLoad } from "@/hooks/useData";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Results {
  organizations: { id: number; name: string; city: string | null }[];
  contacts: { id: number; name: string; phone: string | null; email: string | null; organizationName: string | null }[];
  deals: { id: number; title: string; value: number; currency: string; organizationName: string | null }[];
}
interface Hit {
  to: string;
  name: string;
  detail: string;
  icon: LucideIcon;
}
const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");

/** One box for companies, contacts and deals. "/" jumps to it from anywhere. */
export function GlobalSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDebounced(text.trim(), 200);
  const load = useLoad<Results>(open && q.length >= 2 ? "/search" : null, { q });

  // Results for the previous text would open the wrong record.
  const settled = !load.loading && q === text.trim();
  const hits: Hit[] = load.data && settled
    ? [
        ...load.data.organizations.map((o) => ({ to: `/organizations/${o.id}`, name: o.name, detail: o.city ?? "", icon: Building2 })),
        ...load.data.contacts.map((c) => ({ to: `/contacts/${c.id}`, name: c.name, detail: join(c.organizationName, c.phone ?? c.email), icon: UserRound })),
        ...load.data.deals.map((d) => ({ to: `/deals/${d.id}`, name: d.title, detail: join(d.organizationName, formatMoney(d.value, d.currency)), icon: CircleDollarSign })),
      ]
    : [];

  useEffect(() => {
    const focus = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== "/" || event.metaKey || event.ctrlKey || target.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);

  function go(hit: Hit | undefined) {
    if (!hit) return;
    setOpen(false);
    setText("");
    input.current?.blur();
    navigate(hit.to);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") return setOpen(false);
    if (event.key === "Enter") return go(hits[active]);
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step || hits.length === 0) return;
    event.preventDefault();
    setActive((active + step + hits.length) % hits.length);
  }

  const showing = open && q.length >= 2;
  return (
    <div className="relative min-w-0 flex-1 md:w-72 md:flex-none" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <Search aria-hidden className="text-muted-foreground absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
      <Input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded={showing}
        aria-controls="search-results"
        aria-autocomplete="list"
        aria-activedescendant={showing && hits[active] ? `search-${active}` : undefined}
        aria-label={t("search.label")}
        placeholder={t("search.label")}
        autoComplete="off"
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        className="bg-tile h-11 pl-10"
      />
      {showing && (
        <div className="bg-popover text-popover-foreground ring-foreground/10 absolute top-full right-0 left-0 z-40 mt-2 max-h-[70svh] min-w-72 overflow-y-auto rounded-3xl p-2 text-sm shadow-lg ring-1">
          <p role="status" className={cn("text-muted-foreground px-3 py-2", hits.length > 0 && "sr-only")}>
            {load.error
              ? errorText(load.error)
              : !settled
                ? t("common.loading")
                : t("search.results", { count: hits.length })}
          </p>
          <ul id="search-results" role="listbox" aria-label={t("search.label")}>
            {hits.map((hit, i) => (
              <li
                key={hit.to}
                id={`search-${i}`}
                role="option"
                aria-selected={i === active}
                // Keeps the focus in the box, so the list is still open when the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setActive(i)}
                onClick={() => go(hit)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2", i === active && "bg-accent")}
              >
                <hit.icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{hit.name}</span>
                  {hit.detail && <span className="text-muted-foreground block truncate text-xs">{hit.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

