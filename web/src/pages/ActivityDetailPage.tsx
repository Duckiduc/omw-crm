import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, Pencil, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { NotesPanel } from "@/components/domain/NotesPanel";
import { DatePicker } from "@/components/domain/DatePicker";
import { LoadingPage } from "@/components/Loading";
import { activitiesApi } from "@/lib/api/activities";
import { contactsApi } from "@/lib/api/contacts";
import { organizationsApi } from "@/lib/api/organizations";
import { dealsApi } from "@/lib/api/deals";
import { activityNotesApi } from "@/lib/api/notes";
import { toDateInputValue } from "@/lib/dashboard";
import { withCurrent } from "@/lib/options";
import { useToast } from "@/hooks/useToast";
import { cn } from "@/lib/utils";
import type { Activity } from "@/lib/types/activity";
import type { Contact } from "@/lib/types/contact";
import type { Organization } from "@/lib/types/organization";
import type { Deal } from "@/lib/types/deal";
import type { ActivityNote } from "@/lib/types/note";

const TYPE_OPTIONS = [
  { value: "call", label: "Call" },
  { value: "email", label: "Email" },
  { value: "meeting", label: "Meeting" },
  { value: "note", label: "Note" },
  { value: "task", label: "Task" },
] as const;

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

export default function ActivityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [activity, setActivity] = useState<Activity | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [notes, setNotes] = useState<ActivityNote[]>([]);
  const [isEditing, setIsEditing] = useState(false);

  const form = useForm<ActivityFormValues>({ resolver: zodResolver(activityFormSchema) });

  async function loadActivity() {
    if (!id) return;
    const res = await activitiesApi.get(Number(id));
    if (res.data) {
      setActivity(res.data);
    } else {
      showToast(res.error ?? "Activity not found", "error");
      navigate("/activities");
    }
  }

  async function loadNotes() {
    if (!id) return;
    const res = await activityNotesApi.list(Number(id));
    if (res.data) setNotes(res.data.notes);
  }

  useEffect(() => {
    loadActivity();
    loadNotes();
    contactsApi.list({ limit: 100 }).then((res) => res.data && setContacts(res.data.contacts));
    organizationsApi.list({ limit: 100 }).then((res) => res.data && setOrganizations(res.data.organizations));
    dealsApi.list({ limit: 100 }).then((res) => res.data && setDeals(res.data.deals));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function startEditing() {
    if (!activity) return;
    form.reset({
      type: activity.type,
      subject: activity.subject,
      description: activity.description ?? "",
      dueDate: toDateInputValue(activity.due_date),
      contactId: activity.contact_id ?? undefined,
      organizationId: activity.organization_id ?? undefined,
      dealId: activity.deal_id ?? undefined,
    });
    setIsEditing(true);
  }

  async function onSubmit(values: ActivityFormValues) {
    if (!activity) return;
    const res = await activitiesApi.update(activity.id, {
        ...values,
        contactId: values.contactId ?? null,
        organizationId: values.organizationId ?? null,
        dealId: values.dealId ?? null,
      });
    if (res.data) {
      showToast("Activity updated", "success");
      setIsEditing(false);
      loadActivity();
    } else {
      showToast(res.error ?? "Failed to update activity", "error");
    }
  }

  async function handleToggleComplete() {
    if (!activity) return;
    const res = await activitiesApi.toggleComplete(activity.id);
    if (res.data) loadActivity();
  }

  if (!activity) return <LoadingPage />;

  return (
    <div className="grid gap-6">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-sm" onClick={() => navigate("/activities")}>
          <ArrowLeft />
        </Button>
        <h1 className={cn("text-3xl font-bold tracking-tight", activity.completed && "text-muted-foreground line-through")}>
          {activity.subject}
        </h1>
        <Button variant="outline" size="sm" onClick={handleToggleComplete}>
          <Check /> {activity.completed ? "Mark incomplete" : "Mark complete"}
        </Button>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Details</CardTitle>
          {!isEditing && (
            <Button variant="outline" size="sm" onClick={startEditing}>
              <Pencil /> Edit
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {isEditing ? (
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
                              activity?.contact_id && { id: activity.contact_id, firstName: activity.contact_name ?? "Current contact", lastName: "" },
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
                              activity?.organization_id && { id: activity.organization_id, name: activity.organization_name ?? "Current organization" },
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
                              activity?.deal_id && { id: activity.deal_id, title: activity.deal_title ?? "Current deal" },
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
                <div className="flex gap-2">
                  <Button type="submit" disabled={form.formState.isSubmitting}>
                    Save changes
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setIsEditing(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            </Form>
          ) : (
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-muted-foreground">Type</dt>
                <dd className="capitalize">{activity.type}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Due date</dt>
                <dd>{activity.due_date ? new Date(activity.due_date).toLocaleDateString() : "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Contact</dt>
                <dd>{activity.contact_name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Organization</dt>
                <dd>{activity.organization_name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Deal</dt>
                <dd>{activity.deal_title ?? "—"}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground">Description</dt>
                <dd className="whitespace-pre-wrap">{activity.description ?? "—"}</dd>
              </div>
            </dl>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notes</CardTitle>
        </CardHeader>
        <CardContent>
          <NotesPanel
            notes={notes}
            onAdd={async (content) => {
              const res = await activityNotesApi.create(activity.id, content);
              if (res.data) loadNotes();
              return res;
            }}
            onUpdate={async (noteId, content) => {
              const res = await activityNotesApi.update(noteId, content);
              if (res.data) loadNotes();
              return res;
            }}
            onDelete={async (noteId) => {
              const res = await activityNotesApi.remove(noteId);
              if (res.data) loadNotes();
              return res;
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
