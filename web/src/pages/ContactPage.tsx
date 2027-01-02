import { useRef, useState } from "react";
import { Camera, CheckCheck, Download, ImageOff, UserX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { FormDialog } from "@/components/FormDialog";
import { DataState, Facts, PageHeader, Section, Tile } from "@/components/Page";
import { contactName } from "@/components/Picker";
import { PermissionDialog } from "@/components/records/PermissionDialog";
import { PersonalPanels } from "@/components/records/PersonalPanels";
import { QuickLog } from "@/components/records/QuickLog";
import { RecordActions } from "@/components/records/RecordActions";
import { LINK, StatusBadge } from "@/components/records/shared";
import { Timeline } from "@/components/records/Timeline";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { useUser } from "@/hooks/useAuth";
import { useAction, useLoad } from "@/hooks/useData";
import { useEditor } from "@/hooks/useEditor";
import { api, apiUrl } from "@/lib/api";
import { formatDay, formatRelative } from "@/lib/format";
import type { Channel, ContactDetail, Deal, Permission } from "@/lib/types";
import { AddButton, DealList } from "./OrganizationPage";

export default function ContactPage() {
  const { id } = useParams();
  const load = useLoad<ContactDetail>(`/contacts/${id}`);
  return <DataState load={load}>{(contact) => <Detail key={contact.id} contact={contact} />}</DataState>;
}

function Detail({ contact: c }: { contact: ContactDetail }) {
  const { t } = useTranslation();
  const user = useUser();
  const { edit } = useEditor();
  const { run, busy } = useAction();
  const name = contactName(c);
  const professional = c.category === "professional";
  const canWrite = user.role !== "reader" && !c.anonymisedAt;
  const deals = useLoad<{ deals: Deal[] }>(professional ? "/deals" : null, { contactId: c.id, limit: 50 });
  const self = { id: c.id, name };
  const organization = c.organizationId ? { id: c.organizationId, name: c.organizationName ?? "" } : null;

  return (
    <div className="grid gap-6">
      <div className="flex items-start gap-4 md:gap-6">
        <Photo contact={c} name={name} />
        <div className="min-w-0 flex-1">
          <PageHeader
            over={
              <span>
                {c.position}
                {organization && (
                  <>
                    {c.position && " · "}
                    <Link to={`/organizations/${organization.id}`} className={LINK}>
                      {organization.name}
                    </Link>
                  </>
                )}
              </span>
            }
            title={name}
          >
            {c.canEdit && !professional && (
              <Button variant="outline" disabled={busy} onClick={() => void run(() => api.patch(`/contacts/${c.id}/log-contact`))}>
                <CheckCheck />
                {t("contact.contactedToday")}
              </Button>
            )}
            {c.canEdit && !c.anonymisedAt && <RecordActions kind="contact" record={c} name={name} />}
          </PageHeader>
        </div>
      </div>

      {c.anonymisedAt && <p className="bg-tile rounded-2xl p-4 text-sm">{t("contact.anonymised", { date: formatDay(c.anonymisedAt) })}</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label={t("common.phone")}>{c.phone ? <a href={`tel:${c.phone}`} className={LINK}>{c.phone}</a> : "–"}</Tile>
        <Tile label={t("common.email")}>{c.email ? <a href={`mailto:${c.email}`} className={LINK} title={c.email}>{c.email}</a> : "–"}</Tile>
        <Tile label={t("contact.lastContacted")}>{c.lastContactedAt ? formatRelative(c.lastContactedAt) : t("organization.neverContacted")}</Tile>
        <Tile label={professional ? t("common.owner") : t("contact.relationship")}>
          {professional ? c.ownerName : c.relationship ? t(`relationship.${c.relationship}`) : "–"}
        </Tile>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid gap-6">
          {canWrite && <QuickLog contactId={c.id} />}
          <Timeline ids={{ contactId: c.id }} />
        </div>
        <div className="grid gap-6">
          {professional ? (
            <>
              <Section
                title={t("nav.deals")}
                action={canWrite && <AddButton label={t("deal.add")} onClick={() => edit("deal", { defaults: { contact: self, organization } })} />}
              >
                <DataState load={deals} rows={1}>
                  {(data) => (
                    <DealList
                      deals={data.deals.map((d) => ({
                        id: d.id,
                        title: d.title,
                        value: Number(d.value),
                        currency: d.currency,
                        expectedCloseDate: d.expected_close_date,
                        stageName: d.stage_name,
                        stageKind: d.stage_kind,
                      }))}
                    />
                  )}
                </DataState>
              </Section>
              <DataProtection contact={c} name={name} />
            </>
          ) : (
            <PersonalPanels contactId={c.id} />
          )}
          <Section title={t("common.details")}>
            <div className="mb-4 flex flex-wrap gap-1.5">
              <StatusBadge status={c.status} />
              {c.tags.map((tag) => <Badge key={tag} variant="secondary">{tag}</Badge>)}
            </div>
            <Facts
              items={[
                [t("contact.birthday"), c.birthday && formatDay(c.birthday)],
                [t("contact.checkIn"), c.checkInFrequencyDays && t("contact.everyDays", { count: c.checkInFrequencyDays })],
                [t("contact.howWeMet"), c.howWeMet],
                [t("common.notes"), c.notes],
                [
                  t("contact.jobs"),
                  (c.jobs.length > 1 || c.jobs.some((job) => job.endedOn)) &&
                    c.jobs.map((job, i) => (
                      <span key={i} className="block">
                        <Link to={`/organizations/${job.organizationId}`} className={LINK}>
                          {job.organizationName}
                        </Link>
                        {[job.position, job.endedOn ? t("contact.until", { date: formatDay(job.endedOn) }) : t("contact.currentJob")].filter(Boolean).map((part) => ` · ${part}`)}
                      </span>
                    )),
                ],
              ]}
            />
          </Section>
        </div>
      </div>
    </div>
  );
}

function Photo({ contact, name }: { contact: ContactDetail; name: string }) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="grid shrink-0 justify-items-center gap-1">
      <PersonAvatar name={name} photoUrl={contact.photoUrl} className="size-16 text-lg md:size-20" />
      {contact.canEdit && (
        <div className="flex">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            hidden
            aria-label={t("contact.photo")}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const form = new FormData();
              form.set("photo", file);
              void run(() => api.post(`/contacts/${contact.id}/photo`, form));
              e.target.value = "";
            }}
          />
          <Button variant="ghost" size="icon-sm" disabled={busy} aria-label={t("contact.photo")} title={t("contact.photo")} onClick={() => input.current?.click()}>
            <Camera />
          </Button>
          {contact.photoUrl && (
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={busy}
              aria-label={t("contact.removePhoto")}
              title={t("contact.removePhoto")}
              onClick={() => void run(() => api.delete(`/contacts/${contact.id}/photo`))}
            >
              <ImageOff />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

const isReachable = (permission: Permission) => permission === "allowed" || permission === "consented";

/** Where the data came from, what the person agreed to, and their right to a copy or to be forgotten. */
function DataProtection({ contact: c, name }: { contact: ContactDetail; name: string }) {
  const { t } = useTranslation();
  const user = useUser();
  const [channel, setChannel] = useState<Channel | null>(null);
  const [erasing, setErasing] = useState(false);
  const current = { email: c.emailPermission, phone: c.phonePermission };
  return (
    <Section title={t("permission.section")}>
      <div className="grid gap-3">
        {(["email", "phone"] as const).map((key) => (
          <div key={key} className="bg-tile flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3 text-sm">
            <div>
              <span className="font-medium">{t(`permission.channel_${key}`)}</span>{" "}
              <Badge variant={isReachable(current[key]) ? "secondary" : "destructive"}>{t(`permission.state_${current[key]}`)}</Badge>
            </div>
            {user.role !== "reader" && !c.anonymisedAt && (
              <Button variant="outline" size="sm" aria-label={`${t("permission.change")} – ${t(`permission.channel_${key}`)}`} onClick={() => setChannel(key)}>
                {t("permission.change")}
              </Button>
            )}
          </div>
        ))}
        <Facts
          items={[
            [t("contact.dataSource"), c.dataSource ?? <span key="source" className="text-alert-text">{t("permission.sourceMissing")}</span>],
            [t("contact.audience"), t(`audience.${c.audience}`)],
          ]}
        />
        {c.permissions.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">{t("permission.history")}</summary>
            <ul className="mt-2 grid gap-2">
              {c.permissions.map((p) => (
                <li key={p.id}>
                  {t(`permission.channel_${p.channel}`)} · {t(`permission.${p.status}`)} · {formatDay(p.decidedOn)}
                  <span className="text-muted-foreground block text-xs">
                    {[p.source, p.expiresOn && t("permission.until", { date: formatDay(p.expiresOn) }), p.userName].filter(Boolean).join(" · ")}
                  </span>
                  {p.wording && <q className="text-muted-foreground block text-xs">{p.wording}</q>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {user.role === "admin" && (
          <div className="flex flex-wrap gap-2">
            <a href={apiUrl(`/contacts/${c.id}/personal-data`)} download className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Download />
              {t("permission.exportPerson")}
            </a>
            <Button variant="destructive" size="sm" onClick={() => setErasing(true)}>
              <UserX />
              {t("permission.erasePerson")}
            </Button>
          </div>
        )}
      </div>
      {channel && <PermissionDialog contactId={c.id} channel={channel} canConsent={!!c.canEdit} onClose={() => setChannel(null)} />}
      {erasing && <EraseDialog contactId={c.id} name={name} onClose={() => setErasing(false)} />}
    </Section>
  );
}

function EraseDialog({ contactId, name, onClose }: { contactId: number; name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { run, busy } = useAction();
  const erase = (mode: "delete" | "anonymise") =>
    run(async () => {
      await api.post(`/contacts/${contactId}/erase`, { mode });
      onClose();
      if (mode === "delete") navigate("/contacts", { replace: true });
    }, t("permission.erased"));
  return (
    <FormDialog title={t("permission.eraseTitle", { name })} description={t("common.cannotUndo")} onClose={onClose}>
      <div className="grid gap-4">
        {(["anonymise", "delete"] as const).map((mode) => (
          <div key={mode} className="grid gap-2">
            <p>{t(`permission.${mode}Detail`)}</p>
            <Button variant="destructive" disabled={busy} className="justify-self-start" onClick={() => void erase(mode)}>
              {t(`permission.${mode}`)}
            </Button>
          </div>
        ))}
      </div>
    </FormDialog>
  );
}
