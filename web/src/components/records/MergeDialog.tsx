import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "@/components/FormDialog";
import { DataState } from "@/components/Page";
import { Picker } from "@/components/Picker";
import { Button } from "@/components/ui/button";
import { useAction, useLoad } from "@/hooks/useData";
import { api } from "@/lib/api";
import { formatDay } from "@/lib/format";
import type { Option } from "@/lib/types";

type Row = Record<string, unknown>;

/** Merges another record into this one. Where both have a value, the user picks which one stays. */
export function MergeDialog({ kind, id, name, onClose }: { kind: "organization" | "contact"; id: number; name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [other, setOther] = useState<Option | null>(null);
  const path = kind === "organization" ? "/organizations" : "/contacts";
  const mine = useLoad<Row>(`${path}/${id}`);
  const theirs = useLoad<Row>(other ? `${path}/${other.id}` : null);
  return (
    <FormDialog title={t("merge.title", { name })} description={t("merge.intro")} onClose={onClose}>
      <Picker
        kind={kind}
        autoFocus
        aria-label={t("merge.choose")}
        placeholder={t("merge.choose")}
        value={other}
        onChange={setOther}
        excludeId={id}
        query={kind === "contact" && mine.data ? { category: String(mine.data.category) } : undefined}
      />
      {other && (
        <DataState load={theirs}>
          {(their) => mine.data && <Conflicts key={other.id} {...{ kind, id, onClose }} mine={mine.data} theirs={their} otherId={other.id} />}
        </DataState>
      )}
    </FormDialog>
  );
}

const ORGANIZATION_FIELDS = ["name", "legalName", "siren", "siret", "vatNumber", "activityCode", "type", "industry", "website", "phone", "email", "address", "postalCode", "city", "country", "ownerId"] as const;
const CONTACT_FIELDS = ["firstName", "lastName", "email", "phone", "position", "organizationId", "status", "birthday", "dataSource", "audience", "ownerId"] as const;
type Field = (typeof ORGANIZATION_FIELDS)[number] | (typeof CONTACT_FIELDS)[number];

function Conflicts({
  kind,
  id,
  otherId,
  mine,
  theirs,
  onClose,
}: {
  kind: "organization" | "contact";
  id: number;
  otherId: number;
  mine: Row;
  theirs: Row;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const [taken, setTaken] = useState<string[]>([]);
  const fields: readonly Field[] = kind === "organization" ? ORGANIZATION_FIELDS : CONTACT_FIELDS;
  const conflicts = fields.filter((field) => mine[field] && theirs[field] && mine[field] !== theirs[field]);

  const LABELS: Partial<Record<Field, string>> = {
    name: t("common.name"), firstName: t("common.firstName"), lastName: t("common.lastName"), email: t("common.email"), phone: t("common.phone"),
    ownerId: t("common.owner"), organizationId: t("common.organization"), siren: "SIREN", siret: "SIRET",
    legalName: t("organization.legalName"), vatNumber: t("organization.vatNumber"), activityCode: t("organization.activityCode"),
    type: t("organization.type"), industry: t("organization.industry"), website: t("organization.website"), address: t("organization.address"),
    postalCode: t("organization.postalCode"), city: t("organization.city"), country: t("organization.country"),
    position: t("contact.position"), status: t("contact.status"), birthday: t("contact.birthday"), dataSource: t("contact.dataSource"), audience: t("contact.audience"),
  };
  function show(row: Row, field: Field): string {
    const value = String(row[field]);
    if (field === "ownerId") return String(row.ownerName ?? value);
    if (field === "organizationId") return String(row.organizationName ?? value);
    if (field === "type") return t(`organizationType.${value as "customer"}`);
    if (field === "status") return t(`status.${value as "hot"}`);
    if (field === "audience") return t(`audience.${value as "consumer"}`);
    if (field === "birthday") return formatDay(value);
    return value;
  }

  async function merge() {
    await run(async () => {
      await api.post(kind === "organization" ? "/merge/organizations" : "/merge/contacts", { keepId: id, removeId: otherId, takeFromRemoved: taken });
      // Before the screen reloads: the other record no longer exists.
      onClose();
    }, t("merge.done"));
  }

  return (
    <div className="grid gap-4">
      {conflicts.length === 0 ? (
        <p>{t("merge.noConflict")}</p>
      ) : (
        <div className="grid gap-3">
          <p>{t("merge.pick")}</p>
          {conflicts.map((field) => (
            <fieldset key={field} className="bg-accent/60 rounded-2xl p-3">
              <legend className="float-left mb-1.5 w-full text-xs font-medium">{LABELS[field]}</legend>
              <div className="clear-both grid gap-1.5 sm:grid-cols-2">
                {[false, true].map((fromOther) => (
                  <label key={String(fromOther)} className="flex min-w-0 items-start gap-2">
                    <input
                      type="radio"
                      name={field}
                      className="accent-primary mt-1"
                      checked={taken.includes(field) === fromOther}
                      onChange={() => setTaken((list) => (fromOther ? [...list, field] : list.filter((f) => f !== field)))}
                    />
                    <span className="min-w-0 break-words">{show(fromOther ? theirs : mine, field)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      )}
      <p className="text-muted-foreground">{t("merge.keepsBoth")}</p>
      <Button disabled={busy} onClick={merge}>
        {t("merge.confirm")}
      </Button>
    </div>
  );
}
