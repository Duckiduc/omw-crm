import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarPlus, Plus } from "lucide-react";
import { Board, type BoardColumn, type BoardTile } from "@/components/dashboard/Board";
import { Panel, PanelAction } from "@/components/dashboard/Panel";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ContactMode } from "@/contexts/ContactModeContext";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/useToast";
import { useContactMode } from "@/hooks/useContactMode";
import { activitiesApi } from "@/lib/api/activities";
import { contactImportantDatesApi } from "@/lib/api/contactImportantDates";
import { contactsApi } from "@/lib/api/contacts";
import { dealsApi } from "@/lib/api/deals";
import {
  formatCalendarDate,
  formatDate,
  isActivityOverdue,
  isClosedStage,
  isDealOverdue,
  summarizeWeeks,
  type Segment,
} from "@/lib/dashboard";
import { buildDealColumns } from "@/lib/dealColumns";
import { moveDeal } from "@/lib/moveDeal";
import { fetchAll, MAX_PAGE_SIZE } from "@/lib/fetchAll";
import type { Activity } from "@/lib/types/activity";
import type { Contact, ContactStatus, UpcomingContactImportantDate } from "@/lib/types/contact";
import type { Deal, DealStage } from "@/lib/types/deal";
import { cn } from "@/lib/utils";

// Loaded separately so the charting library doesn't slow down the other pages.
const GlanceCharts = lazy(() => import("@/components/dashboard/Charts"));

const OPEN_FORM = { openForm: true };
const MAX_PEOPLE = 8;
const TABLE_ROWS = 6;

interface DashboardData {
  mode: ContactMode;
  contacts: Contact[];
  activities: Activity[];
  stages: DealStage[];
  deals: Deal[];
  dates: UpcomingContactImportantDate[];
  checkIns: Contact[];
}

async function unwrap<T>(promise: Promise<{ data?: T; error?: string }>): Promise<T> {
  const res = await promise;
  if (!res.data) throw new Error(res.error ?? "Failed to load data");
  return res.data;
}

async function loadDashboard(mode: ContactMode): Promise<DashboardData> {
  const professional = mode === "professional";
  const limit = MAX_PAGE_SIZE;
  const [contacts, activities, stages, deals, dates, checkIns] = await Promise.all([
    fetchAll((page) => contactsApi.list({ page, limit, category: mode }), (r) => r.contacts),
    fetchAll((page) => activitiesApi.list({ page, limit }), (r) => r.activities),
    professional ? unwrap(dealsApi.stages()) : [],
    professional ? fetchAll((page) => dealsApi.list({ page, limit }), (r) => r.deals) : [],
    professional ? [] : unwrap(contactImportantDatesApi.upcoming()),
    professional ? [] : unwrap(contactsApi.overdueCheckIns()),
  ]);
  return { mode, contacts, activities, stages, deals, dates, checkIns };
}

const fullName = (c: Contact) => `${c.firstName} ${c.lastName}`;

function peopleColumns({ checkIns, dates, contacts }: DashboardData): BoardColumn[] {
  const photos = new Map(contacts.map((c) => [c.id, c.photoUrl]));
  const recent = contacts
    .filter((c) => c.lastContactedAt)
    .sort((a, b) => b.lastContactedAt!.localeCompare(a.lastContactedAt!))
    .slice(0, 5);
  return [
    {
      id: "check-ins",
      label: "Time to check in",
      detail: checkIns.length ? String(checkIns.length) : undefined,
      emptyText: "You're all caught up",
      moreTo: "/contacts",
      items: checkIns.map((c) => ({
        id: `check-in-${c.id}`,
        title: fullName(c),
        subtitle: c.lastContactedAt ? `Last contact ${formatDate(c.lastContactedAt)}` : "Not contacted yet",
        person: fullName(c),
        photoUrl: c.photoUrl,
        alert: true,
        to: `/contacts/${c.id}`,
      })),
    },
    {
      id: "dates",
      label: "Upcoming dates",
      detail: dates.length ? String(dates.length) : undefined,
      emptyText: "No important dates coming up",
      moreTo: "/contacts",
      items: dates.map((d) => ({
        id: `date-${d.id}`,
        title: d.contactName,
        subtitle: `${d.label} · ${formatCalendarDate(d.nextOccurrence)}`,
        person: d.contactName,
        photoUrl: photos.get(d.contactId),
        to: `/contacts/${d.contactId}`,
      })),
    },
    {
      id: "recent",
      label: "Recently in touch",
      emptyText: "Log a contact to see it here",
      moreTo: "/contacts",
      items: recent.map((c) => ({
        id: `recent-${c.id}`,
        title: fullName(c),
        subtitle: formatDate(c.lastContactedAt!),
        person: fullName(c),
        photoUrl: c.photoUrl,
        to: `/contacts/${c.id}`,
      })),
    },
  ];
}

const DEAL_TILES: BoardTile[] = [
  { label: "New deal", to: "/deals", state: OPEN_FORM },
  { label: "New contact", to: "/contacts", state: OPEN_FORM },
  { label: "New organi\u00adzation", to: "/organizations", state: OPEN_FORM },
  { label: "New activity", to: "/activities", state: OPEN_FORM },
  { label: "All deals", to: "/deals" },
  { label: "Shared items", to: "/shared" },
];

const PEOPLE_TILES: BoardTile[] = [
  { label: "New contact", to: "/contacts", state: OPEN_FORM },
  { label: "New activity", to: "/activities", state: OPEN_FORM },
  { label: "All contacts", to: "/contacts" },
  { label: "Shared items", to: "/shared" },
];

interface PersonSummary {
  contact: Contact;
  open: number;
  overdue: boolean;
}

function summarizePeople({ contacts, deals, activities, stages, checkIns }: DashboardData): PersonSummary[] {
  const closed = new Set(stages.filter((s) => isClosedStage(s.name)).map((s) => s.id));
  const due = new Set(checkIns.map((c) => c.id));
  return contacts
    .map((contact) => {
      const openDeals = deals.filter(
        (d) =>
          d.contact_id === contact.id &&
          !(d.stage_id !== null && closed.has(d.stage_id)) &&
          !isClosedStage(d.stage_name ?? ""),
      );
      const openActivities = activities.filter((a) => a.contact_id === contact.id && !a.completed);
      return {
        contact,
        open: openDeals.length + openActivities.length + (due.has(contact.id) ? 1 : 0),
        overdue: openDeals.some(isDealOverdue) || openActivities.some(isActivityOverdue) || due.has(contact.id),
      };
    })
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.open - a.open)
    .slice(0, MAX_PEOPLE);
}

function PeopleStrip({ people }: { people: PersonSummary[] }) {
  return (
    <ul className="flex gap-2">
      {people.map(({ contact, open, overdue }) => {
        const label = `${fullName(contact)}${open ? `, ${open} open${overdue ? ", some overdue" : ""}` : ""}`;
        return (
          <li key={contact.id} className="shrink-0">
            <Link
              to={`/contacts/${contact.id}`}
              aria-label={label}
              title={label}
              className="focus-visible:ring-ring/50 relative block rounded-full pb-2 outline-none focus-visible:ring-3"
            >
              <PersonAvatar name={fullName(contact)} photoUrl={contact.photoUrl} className="size-11" />
              {open > 0 && (
                <span
                  className={cn(
                    "absolute bottom-0 left-1/2 flex h-4.5 min-w-4.5 -translate-x-1/2 items-center justify-center rounded-full px-1 text-[0.65rem] font-semibold text-white",
                    overdue ? "bg-alert" : "bg-info",
                  )}
                >
                  {open}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function ActivityStatus({ activity }: { activity: Activity }) {
  if (activity.completed) return <Badge className="bg-info text-white">Completed</Badge>;
  if (isActivityOverdue(activity)) return <Badge className="bg-alert text-white">Overdue</Badge>;
  return <Badge variant="outline">{activity.due_date ? "Scheduled" : "No date"}</Badge>;
}

function ActivityTable({ activities }: { activities: Activity[] }) {
  if (activities.length === 0) {
    return (
      <div className="grid justify-items-start gap-3 py-4">
        <p className="text-muted-foreground text-sm">Calls, meetings and tasks you add will show up here.</p>
        <Button nativeButton={false} render={<Link to="/activities" state={OPEN_FORM} />}>
          <Plus /> Add activity
        </Button>
      </div>
    );
  }
  // Overdue first, then open, then completed; the API already sorts by closeness to today.
  const rank = (a: Activity) => (isActivityOverdue(a) ? 0 : a.completed ? 2 : 1);
  const rows = [...activities].sort((a, b) => rank(a) - rank(b)).slice(0, TABLE_ROWS);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="first:pl-2">Subject</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Due</TableHead>
          <TableHead>With</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((activity) => (
          <TableRow key={activity.id}>
            <TableCell className="max-w-64 truncate font-medium first:pl-2">
              <Link to={`/activities/${activity.id}`} className="underline-offset-4 hover:underline">
                {activity.subject}
              </Link>
            </TableCell>
            <TableCell>
              <ActivityStatus activity={activity} />
            </TableCell>
            <TableCell className="capitalize">{activity.type}</TableCell>
            <TableCell className="tabular-nums">{activity.due_date ? formatDate(activity.due_date) : "—"}</TableCell>
            <TableCell>{activity.contact_name ?? activity.organization_name ?? "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function contactSegments({ mode, contacts, checkIns }: DashboardData): Segment[] {
  if (mode === "personal") {
    const tracked = contacts.filter((c) => c.checkInFrequencyDays);
    const due = new Set(checkIns.map((c) => c.id));
    const overdue = tracked.filter((c) => due.has(c.id)).length;
    return [
      { label: "On track", value: tracked.length - overdue, color: "var(--info)" },
      { label: "Due", value: overdue, color: "var(--alert)" },
      { label: "No reminder set", value: contacts.length - tracked.length, color: "var(--chart-neutral)" },
    ];
  }
  const count = (status: ContactStatus) => contacts.filter((c) => c.status === status).length;
  return [
    { label: "Hot", value: count("hot"), color: "var(--chart-hot)" },
    { label: "Warm", value: count("warm"), color: "var(--chart-warm)" },
    { label: "Cold", value: count("cold"), color: "var(--chart-cold)" },
    { label: "All good", value: count("all_good"), color: "var(--chart-good)" },
  ];
}

export default function Dashboard() {
  const { user } = useAuth();
  const { mode } = useContactMode();
  const { showToast } = useToast();
  const [loaded, setLoaded] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    loadDashboard(mode).then(
      (result) => !cancelled && setLoaded(result),
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Failed to load data"),
    );
    return () => {
      cancelled = true;
    };
  }, [mode, attempt]);

  // Data for the previous mode is treated as still loading.
  const data = loaded?.mode === mode ? loaded : null;
  const professional = mode === "professional";
  const columns = useMemo(() => data && (professional ? buildDealColumns(data) : peopleColumns(data)), [data, professional]);
  const people = useMemo(() => (data ? summarizePeople(data) : []), [data]);

  async function handleMove(itemId: string, stageId: string) {
    const deal = data?.deals.find((d) => `deal-${d.id}` === itemId);
    const stage = data?.stages.find((s) => String(s.id) === stageId);
    if (!deal || !stage) return;
    const failure = await moveDeal(deal, stage, (change) =>
      setLoaded((current) => current && { ...current, deals: change(current.deals) }),
    );
    showToast(failure ?? `Moved to ${stage.name}`, failure ? "error" : "success");
  }

  if (error) {
    return (
      <div className="bg-panel grid justify-items-start gap-3 rounded-[2rem] p-7">
        <h1 className="text-2xl font-bold">The dashboard couldn't load</h1>
        <p className="text-muted-foreground text-sm">{error}</p>
        <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="mb-1">
        <p className="text-muted-foreground text-sm">Welcome back, {user?.firstName}</p>
        <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
          {professional ? "Deal journeys" : "Your people"}
        </h1>
      </div>

      <Panel
        title={professional ? "Open pipeline" : "Keeping in touch"}
        notch={people.length > 0 ? <PeopleStrip people={people} /> : undefined}
        notchWidth={people.length * 52}
        actions={
          <>
            <PanelAction
              icon={Plus}
              label={professional ? "Add deal" : "Add contact"}
              to={professional ? "/deals" : "/contacts"}
              state={OPEN_FORM}
            />
            <PanelAction
              icon={ArrowUpRight}
              label={professional ? "View all deals" : "View all contacts"}
              to={professional ? "/deals" : "/contacts"}
            />
          </>
        }
      >
        <Board
          columns={columns}
          onMove={professional ? handleMove : undefined}
          tiles={professional ? DEAL_TILES : PEOPLE_TILES}
          linkCaption="Lines join deals with the same client in neighbouring stages. Dashed red means one of them is past its close date."
        />
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel
          title="Activities"
          actions={
            <>
              <PanelAction icon={CalendarPlus} label="Add activity" to="/activities" state={OPEN_FORM} />
              <PanelAction icon={ArrowUpRight} label="View all activities" to="/activities" />
            </>
          }
        >
          {data ? <ActivityTable activities={data.activities} /> : <Skeleton className="bg-tile h-64 rounded-[2rem]" />}
        </Panel>
        <Panel title="At a glance">
          <Suspense fallback={<Skeleton className="bg-tile h-80 rounded-[2rem]" />}>
            {data ? (
              <GlanceCharts
                weeks={summarizeWeeks(data.activities)}
                shareTitle={professional ? "Contacts by status" : "Check-in reminders"}
                segments={contactSegments(data)}
              />
            ) : (
              <Skeleton className="bg-tile h-80 rounded-[2rem]" />
            )}
          </Suspense>
        </Panel>
      </div>
    </div>
  );
}
