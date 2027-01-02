import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Choose } from "@/components/fields";
import { DataState, EmptyState, Section } from "@/components/Page";
import { Pager } from "@/components/PageControls";
import { Picker } from "@/components/Picker";
import { useLoad } from "@/hooks/useData";
import i18n from "@/lib/i18n";
import { formatMomentWithTime } from "@/lib/format";
import type { Option, Pagination } from "@/lib/types";

const ACTIONS = [
  "sign_in", "sign_in_failed", "create", "update", "delete", "merge", "import", "import_undone", "export", "export_person",
  "erase_person", "objection", "user_invited", "user_joined", "role_changed", "user_removed", "user_restored", "sessions_ended",
  "password_changed", "password_reset", "two_factor_enabled", "two_factor_disabled", "settings_changed",
] as const;

interface Entry {
  id: string;
  action: (typeof ACTIONS)[number];
  entity_type: string | null;
  entity_id: number | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
  user_name: string | null;
}

export function AuditTab() {
  const { t } = useTranslation();
  const [action, setAction] = useState("");
  const [person, setPerson] = useState<Option | null>(null);
  const [page, setPage] = useState(1);
  const load = useLoad<{ entries: Entry[]; pagination: Pagination }>("/admin/audit", { action, userId: person?.id, page });
  return (
    <Section title={t("admin.audit")}>
      <p className="text-muted-foreground mb-4 text-sm">{t("audit.detail")}</p>
      <div className="mb-4 flex flex-wrap gap-3">
        <Choose aria-label={t("audit.action")} value={action} onChange={(value) => { setAction(value); setPage(1); }} options={ACTIONS.map((value) => ({ value, label: t(`auditAction.${value}`) }))} emptyLabel={t("audit.allActions")} className="bg-tile w-60" />
        <div className="w-60">
          <Picker kind="member" aria-label={t("audit.person")} placeholder={t("audit.person")} value={person} onChange={(value) => { setPerson(value); setPage(1); }} />
        </div>
      </div>
      <DataState load={load}>
        {({ entries, pagination }) =>
          entries.length === 0 ? (
            <EmptyState>{t("common.noMatch")}</EmptyState>
          ) : (
            <div className="grid gap-4">
              <ul className="grid gap-2">
                {entries.map((entry) => <EntryRow key={entry.id} entry={entry} />)}
              </ul>
              <Pager page={pagination.page} totalPages={pagination.totalPages} onChange={setPage} />
            </div>
          )
        }
      </DataState>
    </Section>
  );
}

const show = (value: unknown) =>
  value === null || value === undefined || value === "" ? "–" : typeof value === "object" ? JSON.stringify(value) : String(value);

function EntryRow({ entry }: { entry: Entry }) {
  const { t } = useTranslation();
  const entity = `entity.${entry.entity_type}`;
  const keys = [...new Set([...Object.keys(entry.old_value ?? {}), ...Object.keys(entry.new_value ?? {})])];
  return (
    <li className="bg-tile rounded-2xl p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-medium">
          {t(`auditAction.${entry.action}`)}
          {entry.entity_type && (
            <span className="text-muted-foreground font-normal">
              {" "}
              · {i18n.exists(entity) ? t(entity as "entity.contact") : entry.entity_type}
              {entry.entity_id && ` #${entry.entity_id}`}
            </span>
          )}
        </span>
        <span className="text-muted-foreground text-xs">
          {[entry.user_name, formatMomentWithTime(entry.created_at)].filter(Boolean).join(" · ")}
        </span>
      </div>
      {keys.length > 0 && (
        <details className="mt-1 text-xs">
          <summary className="text-muted-foreground cursor-pointer">{t("audit.values", { count: keys.length })}</summary>
          <dl className="mt-1 grid gap-1">
            {keys.map((key) => (
              <div key={key} className="break-words">
                <dt className="text-muted-foreground inline">{key}: </dt>
                <dd className="inline">
                  {entry.old_value && key in entry.old_value && <del>{show(entry.old_value[key])}</del>}{" "}
                  {entry.new_value && key in entry.new_value && <ins className="no-underline">{show(entry.new_value[key])}</ins>}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </li>
  );
}
