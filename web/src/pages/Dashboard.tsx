import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Users, Building2, DollarSign, ListChecks, Cake, BellRing } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { contactsApi } from "@/lib/api/contacts";
import { organizationsApi } from "@/lib/api/organizations";
import { dealsApi } from "@/lib/api/deals";
import { activitiesApi } from "@/lib/api/activities";
import { contactImportantDatesApi } from "@/lib/api/contactImportantDates";
import { useAuth } from "@/hooks/useAuth";
import { useContactMode } from "@/hooks/useContactMode";
import type { Activity } from "@/lib/types/activity";
import type { Contact, UpcomingContactImportantDate } from "@/lib/types/contact";

interface Stat {
  label: string;
  icon: typeof Users;
  count: number | null;
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { mode } = useContactMode();
  const [stats, setStats] = useState<Record<string, number | null>>({
    contacts: null,
    organizations: null,
    deals: null,
    activities: null,
  });
  const [upcoming, setUpcoming] = useState<Activity[] | null>(null);
  const [upcomingDates, setUpcomingDates] = useState<UpcomingContactImportantDate[] | null>(null);
  const [overdueCheckIns, setOverdueCheckIns] = useState<Contact[] | null>(null);

  useEffect(() => {
    setStats({ contacts: null, organizations: null, deals: null, activities: null });
    contactsApi.list({ limit: 1, category: mode }).then((res) => {
      if (res.data) setStats((s) => ({ ...s, contacts: res.data!.pagination.total }));
    });
    activitiesApi.list({ limit: 1 }).then((res) => {
      if (res.data) setStats((s) => ({ ...s, activities: res.data!.pagination.total }));
    });
    activitiesApi.upcoming().then((res) => {
      if (res.data) setUpcoming(res.data);
    });
    if (mode === "professional") {
      organizationsApi.list({ limit: 1 }).then((res) => {
        if (res.data) setStats((s) => ({ ...s, organizations: res.data!.pagination.total }));
      });
      dealsApi.list({ limit: 1 }).then((res) => {
        if (res.data) setStats((s) => ({ ...s, deals: res.data!.pagination.total }));
      });
    } else {
      contactImportantDatesApi.upcoming().then((res) => {
        if (res.data) setUpcomingDates(res.data);
      });
      contactsApi.overdueCheckIns().then((res) => {
        if (res.data) setOverdueCheckIns(res.data);
      });
    }
  }, [mode]);

  const statCards: Stat[] =
    mode === "personal"
      ? [
          { label: "Personal Contacts", icon: Users, count: stats.contacts },
          { label: "Activities", icon: ListChecks, count: stats.activities },
        ]
      : [
          { label: "Contacts", icon: Users, count: stats.contacts },
          { label: "Organizations", icon: Building2, count: stats.organizations },
          { label: "Deals", icon: DollarSign, count: stats.deals },
          { label: "Activities", icon: ListChecks, count: stats.activities },
        ];

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Welcome back, {user?.firstName}</h1>
        <p className="text-muted-foreground">
          {mode === "personal"
            ? "Here's what's happening with the people in your life."
            : "Here's what's happening in your CRM."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((stat) => (
          <Card key={stat.label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">{stat.label}</CardTitle>
              <stat.icon className="text-muted-foreground size-4" />
            </CardHeader>
            <CardContent>
              {stat.count === null ? (
                <Skeleton className="h-8 w-16" />
              ) : (
                <div className="text-2xl font-bold">{stat.count}</div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className={`grid gap-4 ${mode === "personal" ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
        <Card>
          <CardHeader>
            <CardTitle>Upcoming activities</CardTitle>
          </CardHeader>
          <CardContent>
            {upcoming === null ? (
              <div className="grid gap-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full" />
                ))}
              </div>
            ) : upcoming.length === 0 ? (
              <p className="text-muted-foreground text-sm">No upcoming activities.</p>
            ) : (
              <ul className="grid gap-2">
                {upcoming.map((activity) => (
                  <li key={activity.id} className="flex items-center justify-between text-sm">
                    <span>{activity.subject}</span>
                    <span className="text-muted-foreground">
                      {activity.due_date ? new Date(activity.due_date).toLocaleDateString() : "No due date"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {mode === "personal" ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Cake className="size-4" /> Upcoming dates
              </CardTitle>
            </CardHeader>
            <CardContent>
              {upcomingDates === null ? (
                <div className="grid gap-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-8 w-full" />
                  ))}
                </div>
              ) : upcomingDates.length === 0 ? (
                <p className="text-muted-foreground text-sm">No upcoming important dates.</p>
              ) : (
                <ul className="grid gap-2">
                  {upcomingDates.map((d) => (
                    <li key={d.id} className="flex items-center justify-between text-sm">
                      <span>
                        {d.contactName} — {d.label}
                      </span>
                      <span className="text-muted-foreground">
                        {new Date(d.nextOccurrence).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}

        {mode === "personal" ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BellRing className="size-4" /> People to check in with
              </CardTitle>
            </CardHeader>
            <CardContent>
              {overdueCheckIns === null ? (
                <div className="grid gap-2">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-8 w-full" />
                  ))}
                </div>
              ) : overdueCheckIns.length === 0 ? (
                <p className="text-muted-foreground text-sm">You're all caught up.</p>
              ) : (
                <ul className="grid gap-2">
                  {overdueCheckIns.map((c) => (
                    <li key={c.id} className="flex items-center justify-between text-sm">
                      <span>
                        {c.firstName} {c.lastName}
                      </span>
                      <span className="text-muted-foreground">
                        {c.lastContactedAt ? new Date(c.lastContactedAt).toLocaleDateString() : "Never"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Quick actions</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button onClick={() => navigate("/contacts", { state: { openForm: true } })}>Add contact</Button>
              <Button variant="outline" onClick={() => navigate("/organizations", { state: { openForm: true } })}>
                Add organization
              </Button>
              <Button variant="outline" onClick={() => navigate("/deals", { state: { openForm: true } })}>
                Add deal
              </Button>
              <Button variant="outline" onClick={() => navigate("/activities", { state: { openForm: true } })}>
                Add activity
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
