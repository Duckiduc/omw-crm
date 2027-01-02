import { useState } from "react";
import { ChartNoAxesColumn, Columns3, List, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Board, type BoardColumn } from "@/components/dashboard/Board";
import { Choose } from "@/components/fields";
import { DataState, EmptyState, PageHeader, Section } from "@/components/Page";
import { FilterPills, Pager, SearchField, useStoredView, ViewToggle } from "@/components/PageControls";
import { LINK, ScopePills, StageBadge } from "@/components/records/shared";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useUser } from "@/hooks/useAuth";
import { useDebounced, useLoad } from "@/hooks/useData";
import { useEditor } from "@/hooks/useEditor";
import { useFilters } from "@/hooks/useFilters";
import { formatDay, formatMoney, formatMonth, formatTotals, isPast } from "@/lib/format";
import type { Board as BoardData, Deal, Pagination, Scope, Stage, Total } from "@/lib/types";
import { cn } from "@/lib/utils";

const VIEWS = ["board", "list", "forecast"] as const;
type View = (typeof VIEWS)[number];

export default function DealsPage() {
  const { t } = useTranslation();
  const user = useUser();
  const { edit } = useEditor();
  const [stored, setStored] = useStoredView<View>("deals", VIEWS);
  const { filters, page, set } = useFilters({ search: "", stageId: "", scope: "all", view: "" });
  const view = VIEWS.find((v) => v === filters.view) ?? stored;
  const search = useDebounced(filters.search);
  const query = { search, scope: filters.scope };

  return (
    <div className="grid gap-6">
      <PageHeader title={t("nav.deals")}>
        <ViewToggle
          options={[
            { value: "board", label: t("deal.viewBoard"), icon: Columns3 },
            { value: "list", label: t("deal.viewList"), icon: List },
            { value: "forecast", label: t("deal.viewForecast"), icon: ChartNoAxesColumn },
          ]}
          value={view}
          onChange={(next) => {
            setStored(next);
            set({ view: "", stageId: "" });
          }}
        />
        {user.role !== "reader" && (
          <Button onClick={() => edit("deal")}>
            <Plus />
            {t("deal.add")}
          </Button>
        )}
      </PageHeader>
      <div className="flex flex-wrap items-center gap-3">
        {view !== "forecast" && <SearchField value={filters.search} onChange={(value) => set({ search: value })} label={t("deal.search")} />}
        {view === "list" && <StageFilter value={filters.stageId} onChange={(stageId) => set({ stageId, view: "list" })} />}
        <ScopePills value={filters.scope as Scope} onChange={(scope) => set({ scope })} />
      </div>
      {view === "board" && <Pipeline query={query} />}
      {view === "list" && <DealTable query={{ ...query, stageId: filters.stageId, page }} onPage={(next) => set({ page: next })} />}
      {view === "forecast" && <Forecast scope={filters.scope} />}
    </div>
  );
}

function StageFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  const stages = useLoad<Stage[]>("/deals/stages");
  return (
    <Choose
      aria-label={t("deal.stage")}
      value={value}
      onChange={onChange}
      options={(stages.data ?? []).map((stage) => ({ value: String(stage.id), label: stage.name }))}
      emptyLabel={t("deal.allStages")}
      className="w-44"
    />
  );
}

function Pipeline({ query }: { query: { search: string; scope: string } }) {
  const { t } = useTranslation();
  const { moveDeal } = useEditor();
  const load = useLoad<BoardData>("/deals/board", query);
  // Shown in its new column at once, until the server's answer replaces it.
  const [moved, setMoved] = useState<{ on: BoardData; deal: Deal; stageId: number } | null>(null);

  function columns(board: BoardData): BoardColumn[] {
    const move = moved?.on === board ? moved : null;
    return board.columns.map(({ stage, totals, deals }) => {
      let shown = move ? deals.filter((deal) => deal.id !== move.deal.id) : deals;
      if (move?.stageId === stage.id) shown = [move.deal, ...shown];
      const count = totals.reduce((sum, total) => sum + total.count, 0);
      return {
        id: String(stage.id),
        label: stage.name,
        detail: count > 0 ? `${count} · ${formatTotals(totals)}` : undefined,
        emptyText: t("deal.emptyStage"),
        moreTo: `/deals?${new URLSearchParams({ ...query, view: "list", stageId: String(stage.id) })}`,
        accepts: true,
        hiddenCount: count - deals.length,
        items: shown.map((deal) => {
          const open = stage.kind === "open";
          const late = open && isPast(deal.expected_close_date);
          const notes = [
            formatMoney(deal.value, deal.currency),
            late ? t("deal.closeDatePassed") : open && deal.no_next_step ? t("deal.noNextStep") : null,
          ];
          return {
            id: String(deal.id),
            title: deal.title,
            subtitle: notes.filter(Boolean).join(" · "),
            person: deal.organization_name || deal.contact_name || deal.title,
            photoUrl: deal.organization_name ? null : deal.contact_photo_url,
            alert: late || (open && deal.no_next_step),
            to: `/deals/${deal.id}`,
            movable: deal.can_edit,
          };
        }),
      };
    });
  }

  async function onMove(dealId: string, stageId: string) {
    const board = load.data!;
    const deal = board.columns.flatMap((column) => column.deals).find((d) => String(d.id) === dealId);
    const stage = board.columns.find((column) => String(column.stage.id) === stageId)?.stage;
    if (!deal || !stage) return;
    setMoved({ on: board, deal, stageId: stage.id });
    if (!(await moveDeal(deal, stage))) setMoved(null);
  }

  return (
    <Section>
      <DataState load={load}>{(board) => <Board columns={columns(board)} limit={50} onMove={onMove} />}</DataState>
    </Section>
  );
}

function DealTable({ query, onPage }: { query: Record<string, string | number>; onPage: (page: number) => void }) {
  const { t } = useTranslation();
  const load = useLoad<{ deals: Deal[]; pagination: Pagination }>("/deals", query);
  return (
    <Section>
      <DataState load={load}>
        {({ deals, pagination }) =>
          deals.length === 0 ? (
            <EmptyState>{t("common.noMatch")}</EmptyState>
          ) : (
            <div className="grid gap-5">
              <div className="bg-tile overflow-hidden rounded-[1.5rem]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("deal.title")}</TableHead>
                      <TableHead className="text-right">{t("deal.amount")}</TableHead>
                      <TableHead className="hidden sm:table-cell">{t("deal.stage")}</TableHead>
                      <TableHead className="hidden md:table-cell">{t("common.organization")}</TableHead>
                      <TableHead className="hidden lg:table-cell">{t("deal.expectedClose")}</TableHead>
                      <TableHead className="hidden xl:table-cell">{t("common.owner")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {deals.map((deal) => (
                      <TableRow key={deal.id}>
                        <TableCell className="max-w-72 font-medium whitespace-normal">
                          <Link to={`/deals/${deal.id}`} className={LINK}>
                            {deal.title}
                          </Link>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{formatMoney(deal.value, deal.currency)}</TableCell>
                        <TableCell className="hidden sm:table-cell">
                          <StageBadge name={deal.stage_name} kind={deal.stage_kind} />
                        </TableCell>
                        <TableCell className="hidden max-w-52 truncate md:table-cell">
                          {deal.organization_id && (
                            <Link to={`/organizations/${deal.organization_id}`} className={LINK}>
                              {deal.organization_name}
                            </Link>
                          )}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "hidden lg:table-cell",
                            deal.stage_kind === "open" && isPast(deal.expected_close_date) && "text-alert-text",
                          )}
                        >
                          {deal.expected_close_date && formatDay(deal.expected_close_date)}
                        </TableCell>
                        <TableCell className="hidden xl:table-cell">{deal.owner_name}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pager page={pagination.page} totalPages={pagination.totalPages} onChange={onPage} />
            </div>
          )
        }
      </DataState>
    </Section>
  );
}

const GROUPS = ["month", "owner", "team"] as const;

/** Expected amounts as a table, each with a bar to compare them at a glance. */
function Forecast({ scope }: { scope: string }) {
  const { t } = useTranslation();
  const [by, setBy] = useState<(typeof GROUPS)[number]>("month");
  const load = useLoad<{ rows: (Total & { key: string | null })[] }>("/deals/forecast", { by, scope });
  const label = (key: string | null) =>
    key === null ? t(`forecast.none_${by}`) : by === "month" ? formatMonth(key) : key;
  return (
    <Section
      title={t("forecast.title")}
      action={
        <FilterPills label={t("forecast.by")} options={GROUPS.map((value) => ({ value, label: t(`forecast.by_${value}`) }))} value={by} onChange={setBy} />
      }
    >
      <p className="text-muted-foreground mb-4 max-w-prose text-sm">{t("forecast.explained")}</p>
      <DataState load={load}>
        {({ rows }) => {
          if (rows.length === 0) return <EmptyState>{t("forecast.empty")}</EmptyState>;
          const currencies = [...new Set(rows.map((row) => row.currency))];
          return (
            <div className="grid gap-5">
              {currencies.map((currency) => {
                const shown = rows.filter((row) => row.currency === currency);
                // Amounts in different currencies can't be compared, so each has its own scale.
                const max = Math.max(...shown.map((row) => row.value), 1);
                const sum = (key: "count" | "value" | "weighted") => shown.reduce((total, row) => total + row[key], 0);
                return (
                  <div key={currency} className="bg-tile overflow-x-auto rounded-[1.5rem] p-2">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t(`forecast.by_${by}`)}</TableHead>
                          <TableHead className="hidden w-2/5 md:table-cell">
                            <span className="sr-only">{t("forecast.weighted")}</span>
                          </TableHead>
                          <TableHead className="text-right">{t("forecast.weighted")}</TableHead>
                          <TableHead className="text-right">{t("forecast.total")}</TableHead>
                          <TableHead className="hidden text-right sm:table-cell">{t("nav.deals")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {shown.map((row) => (
                          <TableRow key={row.key ?? ""}>
                            <TableCell className="font-medium first-letter:uppercase">{label(row.key)}</TableCell>
                            <TableCell className="hidden md:table-cell">
                              <div
                                aria-hidden
                                title={`${formatMoney(row.weighted, currency)} / ${formatMoney(row.value, currency)}`}
                                className="bg-info/20 h-3 rounded-r"
                                style={{ width: `${(row.value / max) * 100}%` }}
                              >
                                <div className="bg-info h-full rounded-r" style={{ width: `${row.value ? (row.weighted / row.value) * 100 : 0}%` }} />
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums">{formatMoney(Math.round(row.weighted), currency)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatMoney(row.value, currency)}</TableCell>
                            <TableCell className="hidden text-right tabular-nums sm:table-cell">{row.count}</TableCell>
                          </TableRow>
                        ))}
                        {shown.length > 1 && (
                          <TableRow className="font-semibold">
                            <TableCell>{t("common.total")}</TableCell>
                            <TableCell className="hidden md:table-cell" />
                            <TableCell className="text-right tabular-nums">{formatMoney(Math.round(sum("weighted")), currency)}</TableCell>
                            <TableCell className="text-right tabular-nums">{formatMoney(sum("value"), currency)}</TableCell>
                            <TableCell className="hidden text-right tabular-nums sm:table-cell">{sum("count")}</TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                );
              })}
            </div>
          );
        }}
      </DataState>
    </Section>
  );
}
