import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Plus,
  Search,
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
import { ShareModal } from "@/components/domain/ShareModal";
import { DatePicker } from "@/components/domain/DatePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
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
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [sharingActivity, setSharingActivity] = useState<Activity | null>(null);

  const form = useForm<ActivityFormValues>({
    resolver: zodResolver(activityFormSchema),
    defaultValues: EMPTY_FORM,
  });

  const loadActivities = useCallback(async () => {
    setIsLoading(true);
    const res = await activitiesApi.list({
      page,
      limit: 20,
      search,
      type: typeFilter || undefined,
    });
    if (res.data) {
      setActivities(res.data.activities);
      setTotalPages(res.data.pagination.totalPages);
    } else {
      showToast(res.error ?? "Failed to load activities", "error");
    }
    setIsLoading(false);
  }, [page, search, typeFilter, showToast]);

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
      dueDate: activity.due_date ? activity.due_date.slice(0, 10) : "",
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

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Activities</h1>
        <Button onClick={openCreateDialog}>
          <Plus /> Add activity
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search activities..."
            className="bg-tile pl-10"
          />
        </div>
        <div className="w-40">
          <Select
            value={typeFilter}
            onValueChange={(v) => {
              setPage(1);
              setTypeFilter(v ?? "");
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All types</SelectItem>
              {TYPE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="grid gap-2 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : activities.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">No activities found.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>Subject</TableHead>
                  <TableHead>Due date</TableHead>
                  <TableHead>Related to</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {activities.map((activity) => {
                  const Icon = TYPE_ICONS[activity.type];
                  return (
                    <TableRow
                      key={activity.id}
                      className="cursor-pointer"
                      onClick={() => navigate(`/activities/${activity.id}`)}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleToggleComplete(activity)}
                          className={cn(
                            "flex size-5 items-center justify-center rounded-full border",
                            activity.completed
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-input",
                          )}
                          aria-label="Toggle complete"
                        >
                          {activity.completed && <Check className="size-3" />}
                        </button>
                      </TableCell>
                      <TableCell
                        className={cn("font-medium", activity.completed && "text-muted-foreground line-through")}
                      >
                        <div className="flex items-center gap-2">
                          <Icon className="text-muted-foreground size-4" />
                          {activity.subject}
                        </div>
                      </TableCell>
                      <TableCell>
                        {activity.due_date ? new Date(activity.due_date).toLocaleDateString() : "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {activity.contact_name ?? activity.organization_name ?? activity.deal_title ?? "—"}
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon-sm" onClick={() => setSharingActivity(activity)}>
                            <Share2 />
                          </Button>
                          <Button variant="ghost" size="icon-sm" onClick={() => openEditDialog(activity)}>
                            <Pencil />
                          </Button>
                          <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(activity)}>
                            <Trash2 />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="text-muted-foreground text-sm">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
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
                            {contacts.map((contact) => (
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
                            {organizations.map((org) => (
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
                            {deals.map((deal) => (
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
