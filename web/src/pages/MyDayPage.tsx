import { useState } from "react";
import { Building2, CalendarPlus, FlaskConical, Plus, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Board, type BoardColumn } from "@/components/dashboard/Board";
import { NotchedSection } from "@/components/dashboard/NotchedSection";
import { RecentPeople, recentPeopleWidth, type RecentPerson } from "@/components/dashboard/RecentPeople";
import { ImportDialog } from "@/components/ImportDialog";
import { DataState, EmptyState, PageHeader, Section, Tile } from "@/components/Page";
import { useStoredView } from "@/components/PageControls";
import { contactName } from "@/components/Picker";
import { ActivityRow } from "@/components/records/ActivityRow";
import { LINK, ScopePills } from "@/components/records/shared";
import { Button } from "@/components/ui/button";
import { useUser } from "@/hooks/useAuth";
import { useContactMode } from "@/hooks/useContactMode";
import { useAction, useLoad } from "@/hooks/useData";
import { useEditor } from "@/hooks/useEditor";
import { api } from "@/lib/api";
import { formatDay, formatMoney, formatRelative, formatTotals, isPast } from "@/lib/format";
import type { Activity, Contact, Scope } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Listed<T> {
  total: number;
  items: T[];
}
interface MyDay {
  overdue: Listed<Activity>;
  today: Listed<Activity>;
  noNextStep: Listed<{
    id: number;
    title: string;
    value: number;
    currency: string;
    expected_close_date: string | null;
    stage_name: string;
    organization_id: number | null;
    organization_name: string | null;
    contact_id: number | null;
    contact_name: string | null;
  }>;
  contactAgain: Listed<{ id: number; name: string; city: string | null; last_exchange_at: string | null }>;
  figures: {
    currency: string;
    open_value: number | null;
    open_count: number;
    month_forecast: number | null;
    month_won: number | null;
  }[];
}

export default function MyDayPage() {
  const { mode } = useContactMode();
  return mode === "personal" ? <PersonalDay /> : <WorkDay />;
}

function WorkDay() {
  const { t } = useTranslation();
  const user = useUser();
  const { edit } = useEditor();
  const [scope, setScope] = useStoredView<Scope>("my-day-scope", ["me", "team", "all"]);
  const load = useLoad<MyDay>("/my-day", { scope });
  const people = useLoad<{ people: RecentPerson[] }>("/recent-people", { scope }).data?.people ?? [];
  const empty = useLoad<{ pagination: { total: number } }>(user.role === "admin" ? "/organizations" : null, { limit: 1 });
  const canWrite = user.role !== "reader";

  return (
    <div className="grid gap-6">
      <PageHeader over={t("myDay.hello", { name: user.firstName, date: formatDay(new Date()) })} title={t("nav.myDay")}>
        <ScopePills value={scope} onChange={setScope} />
      </PageHeader>
      {empty.data?.pagination.total === 0 && <GetStarted />}
      <DataState load={load} rows={6}>
        {(day) => (
          <>
            {day.figures.length > 0 && (
              <NotchedSection
                title={t("nav.deals")}
                notch={people.length > 0 && <RecentPeople people={people} />}
                notchWidth={recentPeopleWidth(people.length)}
                action={
                  canWrite && (
                    <Button variant="outline" onClick={() => edit("deal")}>
                      <Plus />
                      {t("deal.add")}
                    </Button>
                  )
                }
              >
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                  <Tile label={t("myDay.openDeals")} detail={t("deal.count", { count: sum(day.figures, "open_count") })}>
                    {totals(day, "open_value")}
                  </Tile>
                  <Tile label={t("myDay.forecast")} detail={t("myDay.forecastDetail")}>
                    {totals(day, "month_forecast")}
                  </Tile>
                  <Tile label={t("myDay.won")} detail={t("myDay.wonDetail")}>
                    {totals(day, "month_won")}
                  </Tile>
                </div>
              </NotchedSection>
            )}
            {day.figures.length === 0 && people.length > 0 && (
              <Section title={t("myDay.recentPeople")}>
                <div className="-m-1 overflow-x-auto p-1">
                  <RecentPeople people={people} />
                </div>
              </Section>
            )}
            <div className="grid items-start gap-6 xl:grid-cols-2">
              <div className="grid gap-6">
                <Activities title={t("myDay.overdue")} list={day.overdue} empty={t("myDay.noOverdue")} />
                <Activities title={t("myDay.today")} list={day.today} empty={t("myDay.noToday")} />
              </div>
              <div className="grid gap-6">
                <Section title={t("myDay.noNextStep")} count={day.noNextStep.total}>
                  {day.noNextStep.total === 0 ? (
                    <EmptyState>{t("myDay.allPlanned")}</EmptyState>
                  ) : (
                    <ul className="grid gap-2">
                      {day.noNextStep.items.map((deal) => (
                        <Row
                          key={deal.id}
                          to={`/deals/${deal.id}`}
                          title={deal.title}
                          detail={[deal.organization_name, formatMoney(deal.value, deal.currency), deal.stage_name].filter(Boolean).join(" · ")}
                          late={isPast(deal.expected_close_date) ? t("deal.closeDatePassed") : undefined}
                          action={canWrite && t("nextStep.plan")}
                          onAction={() =>
                            edit("activity", {
                              defaults: {
                                deal: { id: deal.id, name: deal.title },
                                organization: deal.organization_id ? { id: deal.organization_id, name: deal.organization_name! } : null,
                                contact: deal.contact_id ? { id: deal.contact_id, name: deal.contact_name! } : null,
                              },
                            })
                          }
                        />
                      ))}
                    </ul>
                  )}
                  <Rest list={day.noNextStep} to="/deals" />
                </Section>
                <Section title={t("myDay.contactAgain")} count={day.contactAgain.total}>
                  {day.contactAgain.total === 0 ? (
                    <EmptyState>{t("myDay.noneToContact", { count: user.workspace.contactAgainDays })}</EmptyState>
                  ) : (
                    <ul className="grid gap-2">
                      {day.contactAgain.items.map((company) => (
                        <Row
                          key={company.id}
                          to={`/organizations/${company.id}`}
                          title={company.name}
                          detail={
                            company.last_exchange_at
                              ? t("myDay.lastExchange", { when: formatRelative(company.last_exchange_at) })
                              : t("organization.neverContacted")
                          }
                          action={canWrite && t("nextStep.plan")}
                          onAction={() => edit("activity", { defaults: { organization: { id: company.id, name: company.name } } })}
                        />
                      ))}
                    </ul>
                  )}
                  <Rest list={day.contactAgain} to="/organizations" />
                </Section>
              </div>
            </div>
          </>
        )}
      </DataState>
    </div>
  );
}

const sum = (figures: MyDay["figures"], key: "open_count") => figures.reduce((total, f) => total + f[key], 0);

function totals(day: MyDay, key: "open_value" | "month_forecast" | "month_won"): string {
  const some = day.figures.filter((f) => f[key]).map((f) => ({ currency: f.currency, value: f[key]! }));
  return formatTotals(some.length > 0 ? some : [{ currency: day.figures[0].currency, value: 0 }]);
}

function Activities({ title, list, empty }: { title: string; list: Listed<Activity>; empty: string }) {
  return (
    <Section title={title} count={list.total}>
      {list.total === 0 ? (
        <EmptyState>{empty}</EmptyState>
      ) : (
        <ul className="grid gap-2">
          {list.items.map((activity) => (
            <ActivityRow key={activity.id} activity={activity} />
          ))}
        </ul>
      )}
      <Rest list={list} to="/activities" />
    </Section>
  );
}

function Rest({ list, to }: { list: Listed<unknown>; to: string }) {
  const { t } = useTranslation();
  const count = list.total - list.items.length;
  if (count <= 0) return null;
  return (
    <Link to={to} className={cn("text-muted-foreground mt-3 inline-block text-sm", LINK)}>
      {t("common.more", { count })}
    </Link>
  );
}

function Row({
  to,
  title,
  detail,
  late,
  action,
  onAction,
}: {
  to: string;
  title: string;
  detail: string;
  late?: string;
  action: string | false;
  onAction: () => void;
}) {
  return (
    <li className="bg-tile flex items-center gap-3 rounded-2xl p-3">
      <div className="min-w-0 flex-1">
        <Link to={to} className={cn("text-sm font-medium break-words", LINK)}>
          {title}
        </Link>
        <p className="text-muted-foreground text-xs">
          {detail}
          {late && <span className="text-alert-text"> · {late}</span>}
        </p>
      </div>
      {action && (
        <Button variant="outline" size="sm" aria-label={`${action} – ${title}`} onClick={onAction}>
          <CalendarPlus />
          {action}
        </Button>
      )}
    </li>
  );
}

/** Three ways to begin, while the workspace has no company yet. */
function GetStarted() {
  const { t } = useTranslation();
  const { edit } = useEditor();
  const { run, busy } = useAction();
  const [importing, setImporting] = useState(false);
  return (
    <Section title={t("start.title")}>
      <div className="grid gap-3 md:grid-cols-3">
        {[
          { key: "import", icon: Upload, onClick: () => setImporting(true) },
          { key: "company", icon: Building2, onClick: () => edit("organization") },
          { key: "sample", icon: FlaskConical, onClick: () => void run(() => api.post("/system/sample"), t("start.sampleAdded")) },
        ].map(({ key, icon: Icon, onClick }) => (
          <button
            key={key}
            type="button"
            disabled={busy}
            onClick={onClick}
            className="bg-tile hover:bg-accent focus-visible:ring-ring/50 grid content-start gap-2 rounded-[1.5rem] p-5 text-left outline-none focus-visible:ring-3 disabled:opacity-50"
          >
            <Icon aria-hidden className="size-5" />
            <span className="font-semibold">{t(`start.${key as "import" | "company" | "sample"}`)}</span>
            <span className="text-muted-foreground text-sm">{t(`start.${key as "import" | "company" | "sample"}Detail`)}</span>
          </button>
        ))}
      </div>
      {importing && <ImportDialog kind="organizations" onClose={() => setImporting(false)} />}
    </Section>
  );
}

interface UpcomingDate {
  id: number;
  contactId: number;
  contactName: string;
  label: string;
  nextOccurrence: string;
}

/** People to call, dates coming up and things to do, for someone's own contacts. */
function PersonalDay() {
  const { t } = useTranslation();
  const user = useUser();
  const checkIns = useLoad<Contact[]>("/contacts/overdue-check-ins");
  const dates = useLoad<UpcomingDate[]>("/contact-important-dates/upcoming");
  const day = useLoad<MyDay>("/my-day", { scope: "me" });
  const people = useLoad<{ people: RecentPerson[] }>("/recent-people", { category: "personal" }).data?.people ?? [];
  const { edit } = useEditor();
  const ready = checkIns.data && dates.data && day.data;
  const columns: BoardColumn[] | null = ready
    ? [
        {
          id: "check-ins",
          label: t("personal.checkIns"),
          emptyText: t("personal.noCheckIns"),
          moreTo: "/contacts",
          items: checkIns.data!.map((contact) => ({
            id: `contact-${contact.id}`,
            title: contactName(contact),
            subtitle: contact.lastContactedAt
              ? t("myDay.lastExchange", { when: formatRelative(contact.lastContactedAt) })
              : t("organization.neverContacted"),
            person: contactName(contact),
            photoUrl: contact.photoUrl,
            to: `/contacts/${contact.id}`,
            linkKey: String(contact.id),
          })),
        },
        {
          id: "dates",
          label: t("personal.dates"),
          emptyText: t("personal.noDates"),
          moreTo: "/contacts",
          items: dates.data!.map((date) => ({
            id: `date-${date.id}`,
            title: `${date.contactName} · ${date.label}`,
            subtitle: formatDay(date.nextOccurrence),
            person: date.contactName,
            to: `/contacts/${date.contactId}`,
            linkKey: String(date.contactId),
          })),
        },
        {
          id: "activities",
          label: t("personal.toDo"),
          emptyText: t("myDay.noToday"),
          moreTo: "/activities",
          items: [...day.data!.overdue.items, ...day.data!.today.items].map((activity) => ({
            id: `activity-${activity.id}`,
            title: activity.subject,
            subtitle: formatRelative(activity.due_date!),
            person: activity.contact_name || activity.subject,
            alert: day.data!.overdue.items.includes(activity),
            to: `/activities/${activity.id}`,
            linkKey: activity.contact_id ? String(activity.contact_id) : undefined,
          })),
        },
      ]
    : null;
  return (
    <div className="grid gap-6">
      <PageHeader over={t("myDay.hello", { name: user.firstName, date: formatDay(new Date()) })} title={t("nav.myDay")} />
      <NotchedSection
        title={t("nav.contacts")}
        notch={people.length > 0 && <RecentPeople people={people} />}
        notchWidth={recentPeopleWidth(people.length)}
        action={
          user.role !== "reader" && (
            <Button variant="outline" onClick={() => edit("contact")}>
              <Plus />
              {t("contact.add")}
            </Button>
          )
        }
      >
        <Board columns={columns} linkCaption={t("personal.linkCaption")} />
      </NotchedSection>
    </div>
  );
}
