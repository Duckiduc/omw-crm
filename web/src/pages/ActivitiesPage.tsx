import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Plus,
  Pencil,
  Trash2,
  Phone,
  Mail,
  Users,
  FileText,
  ListTodo,
  Check,
  Share2,
} from "lucide-react";
import { FilterPills, SearchField } from "@/components/PageControls";
import { ShareModal } from "@/components/domain/ShareModal";
import { DatePicker } from "@/components/domain/DatePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { activitiesApi } from "@/lib/api/activities";
import { contactsApi } from "@/lib/api/contacts";
import { organizationsApi } from "@/lib/api/organizations";
import { dealsApi } from "@/lib/api/deals";
import { withCurrent } from "@/lib/options";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import { groupActivities, type ActivityGroup } from "@/lib/activityGroups";
import { formatDate, toDateInputValue } from "@/lib/dashboard";
import { fetchAll, MAX_PAGE_SIZE } from "@/lib/fetchAll";
import { cn } from "@/lib/utils";
import type { Activity, ActivityType } from "@/lib/types/activity";
import type { Contact } from "@/lib/types/contact";
import type { Organization } from "@/lib/types/organization";
import type { Deal } from "@/lib/types/deal";

const TYPE_ICONS: Record<ActivityType, typeof Phone> = {
  call: Phone,
  email: Mail,
  meeting: Users,
  note: FileText,
  task: ListTodo,
};

const TYPE_OPTIONS: { value: ActivityType; label: string }[] = [
  { value: "call", label: "Call" },
  { value: "email", label: "Email" },
  { value: "meeting", label: "Meeting" },
  { value: "note", label: "Note" },
  { value: "task", label: "Task" },
];

/** Completed activities pile up, so only the latest show until asked for. */
const COMPLETED_PREVIEW = 5;

const activityFormSchema = z.object({
  type: z.enum(["call", "email", "meeting", "note", "task"]),
  subject: z.string().trim().min(1, "Subject is required"),
  description: z.string().trim().optional(),
  dueDate: z.string().trim().optional(),
  contactId: z.number().int().optional(),
  organizationId: z.number().int().optional(),
  dealId: z.number().int().optional(),
});

type ActivityFormValues = z.infer<typeof activityFormSchema>;

const EMPTY_FORM: ActivityFormValues = {
  type: "task",
  subject: "",
  description: "",
  dueDate: "",
  contactId: undefined,
  organizationId: undefined,
  dealId: undefined,
};

export default function ActivitiesPage() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const location = useLocation();
  const navigate = useNavigate();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [showAllCompleted, setShowAllCompleted] = useState(false);
  const latestLoad = useRef(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [sharingActivity, setSharingActivity] = useState<Activity | null>(null);

  const form = useForm<ActivityFormValues>({
    resolver: zodResolver(activityFormSchema),
    defaultValues: EMPTY_FORM,
  });

  // Everything is loaded at once: the sections need every activity, and searching stays instant.
  const loadActivities = useCallback(async () => {
    const load = ++latestLoad.current;
    try {
      const all = await fetchAll((page) => activitiesApi.list({ page, limit: MAX_PAGE_SIZE }), (r) => r.activities);
      if (load === latestLoad.current) setActivities(all);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Failed to load activities", "error");
    }
    if (load === latestLoad.current) setIsLoading(false);
  }, [showToast]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

  useEffect(() => {
    contactsApi.list({ limit: 100 }).then((res) => res.data && setContacts(res.data.contacts));
    organizationsApi.list({ limit: 100 }).then((res) => res.data && setOrganizations(res.data.organizations));
    dealsApi.list({ limit: 100 }).then((res) => res.data && setDeals(res.data.deals));
  }, []);

  useEffect(() => {
    if (location.state?.openForm) {
      openCreateDialog();
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  function openCreateDialog() {
    setEditingActivity(null);
    form.reset(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEditDialog(activity: Activity) {
    setEditingActivity(activity);
    form.reset({
      type: activity.type,
      subject: activity.subject,
      description: activity.description ?? "",
      dueDate: toDateInputValue(activity.due_date),
      contactId: activity.contact_id ?? undefined,
      organizationId: activity.organization_id ?? undefined,
      dealId: activity.deal_id ?? undefined,
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: ActivityFormValues) {
    const res = editingActivity
      ? await activitiesApi.update(editingActivity.id, {
        ...values,
        contactId: values.contactId ?? null,
        organizationId: values.organizationId ?? null,
        dealId: values.dealId ?? null,
      })
      : await activitiesApi.create(values);
    if (res.data) {
      showToast(editingActivity ? "Activity updated" : "Activity created", "success");
      setDialogOpen(false);
      loadActivities();
    } else {
      showToast(res.error ?? "Failed to save activity", "error");
    }
  }

  async function handleToggleComplete(activity: Activity) {
    const res = await activitiesApi.toggleComplete(activity.id);
    if (res.data) {
      loadActivities();
    } else {
      showToast(res.error ?? "Failed to update activity", "error");
    }
  }

  async function handleDelete(activity: Activity) {
    if (!(await confirm(`Delete "${activity.subject}"?`))) return;
    const res = await activitiesApi.remove(activity.id);
    if (res.data) {
      showToast("Activity deleted", "success");
      loadActivities();
    } else {
      showToast(res.error ?? "Failed to delete activity", "error");
    }
  }

  const matching = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return activities;
    return activities.filter((a) =>
      [a.subject, a.description, a.contact_name, a.organization_name, a.deal_title].some((text) =>
        text?.toLowerCase().includes(term),
      ),
    );
  }, [activities, search]);
  const groups = useMemo(
    () => groupActivities(typeFilter ? matching.filter((a) => a.type === typeFilter) : matching),
    [matching, typeFilter],
  );
  const openCount = activities.filter((a) => !a.completed).length;

  function renderGroup(group: ActivityGroup) {
    const preview = group.id === "completed" && !showAllCompleted;
    const shown = preview ? group.activities.slice(0, COMPLETED_PREVIEW) : group.activities;
    const hidden = group.activities.length - shown.length;
    return (
      <section key={group.id} aria-labelledby={`group-${group.id}`}>
        <h2 id={`group-${group.id}`} className="mb-2 flex items-center gap-2 px-2 text-sm font-semibold">
          <span className={cn(group.id === "overdue" && "text-alert-text")}>{group.label}</span>
          <span className="text-muted-foreground font-normal tabular-nums">{group.activities.length}</span>
        </h2>
        <ul className="bg-tile divide-y rounded-[2rem] px-5 py-1.5">
          {shown.map(renderActivity)}
          {hidden > 0 && (
            <li className="py-2 text-center">
              <Button variant="ghost" size="sm" onClick={() => setShowAllCompleted(true)}>
                Show {hidden} more
              </Button>
            </li>
          )}
        </ul>
      </section>
    );
  }

  function renderActivity(activity: Activity) {
    const Icon = TYPE_ICONS[activity.type];
    const related = [activity.contact_name, activity.organization_name, activity.deal_title].filter(Boolean);
    return (
      <li key={activity.id} className="flex items-center gap-3 py-3">
        <button
          type="button"
          onClick={() => handleToggleComplete(activity)}
          aria-pressed={activity.completed}
          aria-label={`${activity.subject}: completed`}
          title={activity.completed ? "Mark as not done" : "Mark as done"}
          className={cn(
            "focus-visible:ring-ring/50 flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors outline-none focus-visible:ring-3",
            activity.completed ? "border-info bg-info text-white" : "border-input hover:border-info",
          )}
        >
          {activity.completed && <Check className="size-3.5" />}
        </button>
        <span
          title={TYPE_OPTIONS.find((t) => t.value === activity.type)?.label}
          className="bg-secondary text-secondary-foreground hidden size-9 shrink-0 items-center justify-center rounded-full sm:flex"
        >
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <Link
            to={`/activities/${activity.id}`}
            className={cn(
              "block truncate text-sm font-medium underline-offset-4 hover:underline",
              activity.completed && "text-muted-foreground line-through",
            )}
          >
            {activity.subject}
          </Link>
          {(related.length > 0 || activity.description) && (
            <p className="text-muted-foreground truncate text-xs">{related.join(" · ") || activity.description}</p>
          )}
        </div>
        {activity.due_date && (
          <span className="text-muted-foreground shrink-0 text-sm tabular-nums">{formatDate(activity.due_date)}</span>
        )}
        <div className="flex shrink-0 gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden sm:inline-flex"
            aria-label={`Share ${activity.subject}`}
            title="Share"
            onClick={() => setSharingActivity(activity)}
          >
            <Share2 />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${activity.subject}`} title="Edit" onClick={() => openEditDialog(activity)}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${activity.subject}`} title="Delete" onClick={() => handleDelete(activity)}>
            <Trash2 />
          </Button>
        </div>
      </li>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-sm">{isLoading ? "\u00a0" : `${openCount} open`}</p>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Activities</h1>
        </div>
        <Button size="lg" onClick={openCreateDialog}>
          <Plus /> Add activity
        </Button>
      </div>

      <section className="bg-panel min-w-0 rounded-[2rem] p-5 md:p-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <SearchField label="Search activities" value={search} onChange={setSearch} />
          <FilterPills
            label="Filter by type"
            options={[
              { value: "", label: "All", count: matching.length },
              ...TYPE_OPTIONS.map((type) => ({
                ...type,
                count: matching.filter((a) => a.type === type.value).length,
              })),
            ]}
            value={typeFilter}
            onChange={setTypeFilter}
          />
        </div>

        {isLoading ? (
          <Skeleton className="bg-tile h-80 rounded-[2rem]" />
        ) : groups.length === 0 ? (
          <div className="grid justify-items-center gap-3 py-16 text-center">
            <p className="text-muted-foreground text-sm">
              {activities.length > 0
                ? "No activities match your search and filters."
                : "Calls, meetings and tasks you add will show up here."}
            </p>
            {activities.length === 0 && (
              <Button onClick={openCreateDialog}>
                <Plus /> Add activity
              </Button>
            )}
          </div>
        ) : (
          <div className="grid gap-6">{groups.map(renderGroup)}</div>
        )}
      </section>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingActivity ? "Edit activity" : "New activity"}</DialogTitle>
            <DialogDescription>
              {editingActivity ? "Update this activity's details." : "Add a new activity."}
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Type</FormLabel>
                      <FormControl>
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {TYPE_OPTIONS.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="dueDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Due date</FormLabel>
                      <FormControl>
                        <DatePicker value={field.value ?? ""} onChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="subject"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Subject</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Description</FormLabel>
                    <FormControl>
                      <Textarea rows={3} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid grid-cols-3 gap-4">
                <FormField
                  control={form.control}
                  name="contactId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Contact</FormLabel>
                      <FormControl>
                        <Select
                          value={field.value ? String(field.value) : ""}
                          onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="None" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="">None</SelectItem>
                            {withCurrent<Pick<Contact, "id" | "firstName" | "lastName">>(
                              contacts,
                              editingActivity?.contact_id && { id: editingActivity.contact_id, firstName: editingActivity.contact_name ?? "Current contact", lastName: "" },
                            ).map((contact) => (
                              <SelectItem key={contact.id} value={String(contact.id)}>
                                {contact.firstName} {contact.lastName}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="organizationId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Organization</FormLabel>
                      <FormControl>
                        <Select
                          value={field.value ? String(field.value) : ""}
                          onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="None" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="">None</SelectItem>
                            {withCurrent<Pick<Organization, "id" | "name">>(
                              organizations,
                              editingActivity?.organization_id && { id: editingActivity.organization_id, name: editingActivity.organization_name ?? "Current organization" },
                            ).map((org) => (
                              <SelectItem key={org.id} value={String(org.id)}>
                                {org.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="dealId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Deal</FormLabel>
                      <FormControl>
                        <Select
                          value={field.value ? String(field.value) : ""}
                          onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="None" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="">None</SelectItem>
                            {withCurrent<Pick<Deal, "id" | "title">>(
                              deals,
                              editingActivity?.deal_id && { id: editingActivity.deal_id, title: editingActivity.deal_title ?? "Current deal" },
                            ).map((deal) => (
                              <SelectItem key={deal.id} value={String(deal.id)}>
                                {deal.title}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {editingActivity ? "Save changes" : "Create activity"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {sharingActivity && (
        <ShareModal
          open={!!sharingActivity}
          onOpenChange={(open) => !open && setSharingActivity(null)}
          resourceType="activity"
          resourceId={sharingActivity.id}
          resourceLabel={sharingActivity.subject}
        />
      )}
    </div>
  );
}
