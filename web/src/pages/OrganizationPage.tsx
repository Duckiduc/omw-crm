import { ExternalLink, Lock, Mail, Phone, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { DataState, EmptyState, Facts, PageHeader, Section, Tile } from "@/components/Page";
import { QuickLog } from "@/components/records/QuickLog";
import { RecordActions } from "@/components/records/RecordActions";
import { LINK, StageBadge, TypeBadge, useOptions } from "@/components/records/shared";
import { Timeline } from "@/components/records/Timeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useUser } from "@/hooks/useAuth";
import { useLoad } from "@/hooks/useData";
import { useEditor } from "@/hooks/useEditor";
import { formatDay, formatMoney, formatRelative, formatTotals } from "@/lib/format";
import type { OrganizationDetail } from "@/lib/types";

export default function OrganizationPage() {
  const { id } = useParams();
  const load = useLoad<OrganizationDetail>(`/organizations/${id}`);
  return <DataState load={load}>{(organization) => <Detail key={organization.id} organization={organization} />}</DataState>;
}

function Detail({ organization: o }: { organization: OrganizationDetail }) {
  const { t } = useTranslation();
  const user = useUser();
  const { edit } = useEditor();
  const { countries } = useOptions();
  const canWrite = user.role !== "reader";
  const self = { id: o.id, name: o.name };
  const country = (code: string | null) => (code && code !== "FR" ? countries.find((c) => c.value === code)?.label ?? code : null);
  const address = (...parts: [string | null, string | null, string | null, string | null]) => {
    const [street, postalCode, city, code] = parts;
    return [street, [postalCode, city].filter(Boolean).join(" "), country(code)].filter(Boolean).join("\n");
  };

  return (
    <div className="grid gap-6">
      <PageHeader
        over={
          <span className="flex flex-wrap items-center gap-2">
            <TypeBadge type={o.type} />
            {o.isPrivate && (
              <Badge variant="outline">
                <Lock /> {t("common.private")}
              </Badge>
            )}
            {o.industry}
          </span>
        }
        title={o.name}
      >
        {o.canEdit && <RecordActions kind="organization" record={o} name={o.name} />}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile label={t("common.owner")} detail={o.ownerTeam}>
          {o.ownerName}
        </Tile>
        <Tile
          label={t("organization.lastExchange")}
          detail={o.lastExchange && [t(`activityType.${o.lastExchange.type}`), o.lastExchange.contactName].filter(Boolean).join(" · ")}
        >
          {o.lastExchange ? formatRelative(o.lastExchange.at) : t("organization.neverContacted")}
        </Tile>
        <Tile
          label={t("nextStep.title")}
          detail={o.nextStep && [o.nextStep.subject || t(`activityType.${o.nextStep.type}`), o.nextStep.assigneeName].filter(Boolean).join(" · ")}
        >
          {o.nextStep ? (
            <Link to={`/activities/${o.nextStep.id}`} className={LINK}>
              {formatRelative(o.nextStep.dueDate)}
            </Link>
          ) : canWrite ? (
            <button type="button" className={LINK} onClick={() => edit("activity", { defaults: { organization: self } })}>
              {t("nextStep.plan")}
            </button>
          ) : (
            t("nextStep.none")
          )}
        </Tile>
        <Tile label={t("myDay.openDeals")} detail={t("deal.count", { count: o.openDeals.reduce((n, d) => n + d.count, 0) })}>
          {o.openDeals.length > 0 ? formatTotals(o.openDeals) : formatMoney(0, user.workspace.currency)}
        </Tile>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid gap-6">
          {canWrite && <QuickLog organizationId={o.id} />}
          <Timeline ids={{ organizationId: o.id }} />
        </div>
        <div className="grid gap-6">
          <Section
            title={t("nav.contacts")}
            count={o.contacts.filter((c) => !c.former).length}
            action={canWrite && <AddButton label={t("contact.add")} onClick={() => edit("contact", { defaults: { organization: self } })} />}
          >
            {o.contacts.length === 0 ? (
              <EmptyState>{t("organization.noContacts")}</EmptyState>
            ) : (
              <ul className="grid gap-2">
                {o.contacts.map((c) => (
                  <li key={`${c.id}-${c.startedOn}`} className="bg-tile flex items-center gap-3 rounded-2xl p-3">
                    <PersonAvatar name={c.name} photoUrl={c.photoUrl} />
                    <div className="min-w-0 flex-1">
                      <Link to={`/contacts/${c.id}`} className={`text-sm font-medium ${LINK}`}>
                        {c.name}
                      </Link>
                      <p className="text-muted-foreground truncate text-xs">
                        {c.former
                          ? [c.position, c.endedOn ? t("contact.until", { date: formatDay(c.endedOn) }) : t("contact.former")].filter(Boolean).join(" · ")
                          : c.position}
                      </p>
                    </div>
                    {!c.former && <ReachButtons name={c.name} email={c.email} phone={c.phone} />}
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section
            title={t("nav.deals")}
            count={o.deals.length}
            action={canWrite && <AddButton label={t("deal.add")} onClick={() => edit("deal", { defaults: { organization: self } })} />}
          >
            <DealList deals={o.deals} />
          </Section>
          <Section title={t("common.details")}>
            <Facts
              items={[
                [t("common.phone"), o.phone && <a key="phone" href={`tel:${o.phone}`} className={LINK}>{o.phone}</a>],
                [t("common.email"), o.email && <a key="email" href={`mailto:${o.email}`} className={LINK}>{o.email}</a>],
                [
                  t("organization.website"),
                  o.website && (
                    <a key="website" href={o.website} target="_blank" rel="noreferrer" className={LINK}>
                      {o.website.replace(/^https?:\/\/(www\.)?|\/$/g, "")} <ExternalLink aria-hidden className="inline size-3" />
                    </a>
                  ),
                ],
                [t("organization.legalName"), o.legalName],
                ["SIREN", o.siren?.replace(/(\d{3})(?=\d)/g, "$1 ")],
                ["SIRET", o.siret?.replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, "$1 $2 $3 $4")],
                [t("organization.vatNumber"), o.vatNumber],
                [t("organization.activityCode"), o.activityCode],
                [t("organization.billingAddress"), address(o.address, o.postalCode, o.city, o.country)],
                [t("organization.deliveryAddress"), address(o.deliveryAddress, o.deliveryPostalCode, o.deliveryCity, o.deliveryCountry)],
                [t("organization.customerSince"), o.customerSince && formatDay(o.customerSince)],
                [t("organization.customerUntil"), o.customerUntil && formatDay(o.customerUntil)],
                [t("common.notes"), o.notes],
              ]}
            />
          </Section>
        </div>
      </div>
    </div>
  );
}

export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      <Plus />
      {label}
    </Button>
  );
}

export function ReachButtons({ name, email, phone }: { name: string; email: string | null; phone: string | null }) {
  const { t } = useTranslation();
  const className = "hover:bg-accent focus-visible:ring-ring/50 flex size-9 items-center justify-center rounded-full outline-none focus-visible:ring-3";
  return (
    <div className="flex">
      {phone && (
        <a href={`tel:${phone}`} aria-label={t("contact.call", { name })} title={phone} className={className}>
          <Phone className="size-4" />
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} aria-label={t("contact.write", { name })} title={email} className={className}>
          <Mail className="size-4" />
        </a>
      )}
    </div>
  );
}

export function DealList({ deals }: { deals: OrganizationDetail["deals"] }) {
  const { t } = useTranslation();
  if (deals.length === 0) return <EmptyState>{t("deal.noneHere")}</EmptyState>;
  return (
    <ul className="grid gap-2">
      {deals.map((deal) => (
        <li key={deal.id} className="bg-tile flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl p-3 text-sm">
          <div className="min-w-0">
            <Link to={`/deals/${deal.id}`} className={`font-medium break-words ${LINK}`}>
              {deal.title}
            </Link>
            {deal.expectedCloseDate && deal.stageKind === "open" && (
              <p className="text-muted-foreground text-xs">{t("deal.expectedOn", { date: formatDay(deal.expectedCloseDate) })}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="tabular-nums">{formatMoney(deal.value, deal.currency)}</span>
            <StageBadge name={deal.stageName} kind={deal.stageKind} />
          </div>
        </li>
      ))}
    </ul>
  );
}
