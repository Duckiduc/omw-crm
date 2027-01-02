import { useRef, useState } from "react";
import { Download, Paperclip, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FilterPills } from "@/components/PageControls";
import { DataState, EmptyState, Section } from "@/components/Page";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/hooks/useConfirm";
import { errorText, useAction, useLoad } from "@/hooks/useData";
import { useUser } from "@/hooks/useAuth";
import { api, apiUrl } from "@/lib/api";
import { formatMoment, formatMomentWithTime, formatMoney, formatSize } from "@/lib/format";
import type { Activity, HistoryEntry } from "@/lib/types";
import { ActivityRow } from "./ActivityRow";
import { KIND_ICONS, LINK, type RecordIds } from "./shared";

interface History {
  entries: HistoryEntry[];
  hasMore: boolean;
  planned: Activity[];
}
const KINDS = ["", "call", "email", "meeting", "note", "task", "deal", "file"] as const;

/** What is planned, then everything that happened, newest first. */
export function Timeline({ ids }: { ids: RecordIds }) {
  const { t } = useTranslation();
  const user = useUser();
  const [kind, setKind] = useState<(typeof KINDS)[number]>("");
  const query = { ...ids, kind };
  const load = useLoad<History>("/history", query);
  // Belongs to one first page: once that is reloaded, older pages are fetched again.
  const [older, setOlder] = useState<{ first: History; entries: HistoryEntry[]; hasMore: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  async function loadMore(first: History, offset: number) {
    setLoadingMore(true);
    try {
      const page = await api.get<History>("/history", { ...query, offset });
      setOlder((o) => ({
        first,
        entries: [...(o?.first === first ? o.entries : []), ...page.entries],
        hasMore: page.hasMore,
      }));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Section title={t("timeline.title")} action={user.role !== "reader" && <AddFile ids={ids} />}>
      <FilterPills
        label={t("timeline.filter")}
        options={KINDS.map((value) => ({ value, label: value ? t(`kind.${value}`) : t("common.all") }))}
        value={kind}
        onChange={setKind}
      />
      <div className="mt-4">
        <DataState load={load}>
          {(first) => {
            const more = older?.first === first ? older : null;
            const entries = [...first.entries, ...(more?.entries ?? [])];
            return (
              <div className="grid gap-5">
                {first.planned.length > 0 && !kind && (
                  <div>
                    <h3 className="text-muted-foreground mb-2 text-sm font-medium">{t("timeline.planned")}</h3>
                    <ul className="grid gap-2">
                      {first.planned.map((activity) => (
                        <ActivityRow key={activity.id} activity={activity} />
                      ))}
                    </ul>
                  </div>
                )}
                {entries.length === 0 ? (
                  <EmptyState>{kind ? t("timeline.nothingOfKind") : t("timeline.empty")}</EmptyState>
                ) : (
                  <ol className="grid gap-5">
                    {entries.map((entry) => (
                      <Entry key={`${entry.kind}-${entry.id}-${entry.at}`} entry={entry} ids={ids} />
                    ))}
                  </ol>
                )}
                {(more ?? first).hasMore && (
                  <Button
                    variant="outline"
                    className="justify-self-center"
                    disabled={loadingMore}
                    onClick={() => loadMore(first, entries.length)}
                  >
                    {t("timeline.older")}
                  </Button>
                )}
              </div>
            );
          }}
        </DataState>
      </div>
    </Section>
  );
}

function Entry({ entry, ids }: { entry: HistoryEntry; ids: RecordIds }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { run } = useAction();
  const Icon = KIND_ICONS[entry.kind];
  const { details } = entry;

  async function removeFile() {
    if (await confirm(t("file.confirmDelete", { name: entry.title }))) {
      await run(() => api.delete(`/files/${entry.id}`), t("common.deleted"));
    }
  }

  let heading: string;
  if (entry.kind === "deal") {
    heading =
      details.event === "created"
        ? t("timeline.dealCreated", { deal: entry.title })
        : t("timeline.dealMoved", { deal: entry.title, stage: details.stage });
  } else if (entry.kind === "file") heading = entry.title;
  else heading = entry.title || t(`activityType.${entry.kind}`);

  const to = entry.kind === "deal" ? `/deals/${entry.id}` : `/activities/${entry.id}`;
  const facts = [
    entry.userName,
    details.direction && t(`direction.${details.direction}`),
    details.size && formatSize(details.size),
    details.event && details.value ? formatMoney(details.value, details.currency!) : null,
    details.reason,
  ].filter(Boolean);
  return (
    <li className="flex gap-3">
      <span className="bg-tile flex size-9 shrink-0 items-center justify-center rounded-full">
        <Icon aria-label={t(`kind.${entry.kind}`)} className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          {entry.kind === "file" ? (
            <a href={apiUrl(`/files/${entry.id}`)} className={`text-sm font-medium break-all ${LINK}`}>
              {heading} <Download className="inline size-3.5" aria-label={t("file.download")} />
            </a>
          ) : (
            <Link to={to} className={`text-sm font-medium break-words ${LINK}`}>
              {heading}
            </Link>
          )}
          <time dateTime={entry.at} title={formatMomentWithTime(entry.at)} className="text-muted-foreground text-xs">
            {formatMoment(entry.at)}
          </time>
        </div>
        <p className="text-muted-foreground text-xs">
          {facts.join(" · ")}
          {entry.contactId && entry.contactId !== ids.contactId && (
            <>
              {" · "}
              <Link to={`/contacts/${entry.contactId}`} className={LINK}>
                {entry.contactName}
              </Link>
            </>
          )}
          {entry.kind !== "deal" && entry.dealId && entry.dealId !== ids.dealId && (
            <>
              {" · "}
              <Link to={`/deals/${entry.dealId}`} className={LINK}>
                {entry.dealTitle}
              </Link>
            </>
          )}
        </p>
        {entry.body && <p className="mt-1.5 text-sm break-words whitespace-pre-line">{entry.body}</p>}
        {details.comments?.map((comment, i) => (
          <p key={i} className="border-border mt-1.5 border-l-2 pl-3 text-sm break-words whitespace-pre-line">
            {comment}
          </p>
        ))}
      </div>
      {entry.kind === "file" && details.canEdit && (
        <Button variant="ghost" size="icon-sm" aria-label={t("file.delete", { name: entry.title })} onClick={removeFile}>
          <Trash2 />
        </Button>
      )}
    </li>
  );
}

function AddFile({ ids }: { ids: RecordIds }) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: FileList | null) {
    for (const file of files ?? []) {
      const form = new FormData();
      form.set("file", file);
      for (const [key, id] of Object.entries(ids)) form.set(key, String(id));
      await run(() => api.post("/files", form), t("file.added", { name: file.name }));
    }
    if (input.current) input.current.value = "";
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label={t("file.add")}
        onChange={(e) => void upload(e.target.files)}
      />
      <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
        <Paperclip />
        {busy ? t("file.sending") : t("file.add")}
      </Button>
    </>
  );
}
