import { useState } from "react";
import { Download } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ImportList } from "@/components/ImportList";
import { DataState, EmptyState, Section } from "@/components/Page";
import { LINK } from "@/components/records/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirm } from "@/hooks/useConfirm";
import { useAction, useLoad } from "@/hooks/useData";
import { api, apiUrl } from "@/lib/api";
import { formatMoment } from "@/lib/format";

export function DataTab() {
  const { t } = useTranslation();
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <div className="grid gap-6">
        <Section title={t("data.export")}>
          <div className="grid justify-items-start gap-4 text-sm">
            <p>{t("data.exportDetail")}</p>
            <a href={apiUrl("/system/export")} download className={buttonVariants()}>
              <Download />
              {t("data.exportButton")}
            </a>
          </div>
        </Section>
        <Section title={t("data.imports")}>
          <ImportList />
        </Section>
      </div>
      <Retention />
    </div>
  );
}

interface Person {
  id: number;
  name: string;
  organizationName: string | null;
  lastHeardAt: string | null;
}

/** People nobody has heard from for longer than the rules allow keeping them. */
function Retention() {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { run, busy } = useAction();
  const load = useLoad<{ total: number; people: Person[] }>("/privacy/retention");
  const [chosen, setChosen] = useState<number[]>([]);
  return (
    <Section title={t("retention.title")} count={load.data?.total}>
      <p className="text-muted-foreground mb-4 text-sm">{t("retention.detail")}</p>
      <DataState load={load}>
        {({ people }) => {
          // Only what is still listed, in case the list changed underneath.
          const ids = people.map((p) => p.id).filter((id) => chosen.includes(id));
          const erase = async (mode: "delete" | "anonymise") => {
            if (!(await confirm({ title: t(`retention.${mode}Title`, { count: ids.length }), confirmLabel: t(`permission.${mode}`) }))) return;
            if (await run(() => api.post("/privacy/retention", { ids, mode }), t("permission.erased"))) setChosen([]);
          };
          if (people.length === 0) return <EmptyState>{t("retention.empty")}</EmptyState>;
          return (
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="mr-auto flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={ids.length === people.length}
                    indeterminate={ids.length > 0 && ids.length < people.length}
                    onCheckedChange={(all) => setChosen(all ? people.map((p) => p.id) : [])}
                  />
                  {t("retention.all")}
                </label>
                <Button variant="outline" size="sm" disabled={busy || ids.length === 0} onClick={() => void erase("anonymise")}>{t("permission.anonymise")}</Button>
                <Button variant="destructive" size="sm" disabled={busy || ids.length === 0} onClick={() => void erase("delete")}>{t("permission.delete")}</Button>
              </div>
              <ul className="grid max-h-[32rem] gap-2 overflow-y-auto p-0.5">
                {people.map((person) => (
                  <li key={person.id} className="bg-tile flex items-center gap-3 rounded-2xl p-3 text-sm">
                    <Checkbox
                      aria-label={person.name}
                      checked={chosen.includes(person.id)}
                      onCheckedChange={(on) => setChosen(on ? [...chosen, person.id] : chosen.filter((id) => id !== person.id))}
                    />
                    <div className="min-w-0">
                      <Link to={`/contacts/${person.id}`} className={`font-medium ${LINK}`}>{person.name}</Link>
                      <p className="text-muted-foreground text-xs">
                        {[person.organizationName, person.lastHeardAt && t("retention.lastHeard", { date: formatMoment(person.lastHeardAt) })].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        }}
      </DataState>
    </Section>
  );
}
