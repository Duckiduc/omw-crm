import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { ContactStatusBadge, ContactStatusSelect } from "@/components/domain/ContactStatus";
import { RelationshipBadge, RelationshipSelect } from "@/components/domain/Relationship";
import { TagInput } from "@/components/domain/TagInput";
import { NotesPanel } from "@/components/domain/NotesPanel";
import { ImportantDatesPanel } from "@/components/domain/ImportantDatesPanel";
import { LoadingPage } from "@/components/Loading";
import { contactsApi } from "@/lib/api/contacts";
import { organizationsApi } from "@/lib/api/organizations";
import { contactNotesApi } from "@/lib/api/notes";
import { contactImportantDatesApi } from "@/lib/api/contactImportantDates";
import { useToast } from "@/hooks/useToast";
import type { Contact, ContactImportantDate } from "@/lib/types/contact";
import type { Organization } from "@/lib/types/organization";
import type { ContactNote } from "@/lib/types/note";

const contactFormSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required"),
  lastName: z.string().trim().min(1, "Last name is required"),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  phone: z.string().trim().optional(),
  position: z.string().trim().optional(),
  organizationId: z.number().int().optional(),
  notes: z.string().trim().optional(),
  tags: z.array(z.string()).optional(),
  status: z.enum(["hot", "warm", "cold", "all_good"]),
  relationship: z.enum(["family", "friend", "partner", "acquaintance", "other"]).optional(),
  birthday: z.string().trim().optional(),
  howWeMet: z.string().trim().optional(),
});

type ContactFormValues = z.infer<typeof contactFormSchema>;

export default function ContactDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [contact, setContact] = useState<Contact | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [notes, setNotes] = useState<ContactNote[]>([]);
  const [importantDates, setImportantDates] = useState<ContactImportantDate[]>([]);
  const [isEditing, setIsEditing] = useState(false);

  const form = useForm<ContactFormValues>({ resolver: zodResolver(contactFormSchema) });

  async function loadContact() {
    if (!id) return;
    const res = await contactsApi.get(Number(id));
    if (res.data) {
      setContact(res.data);
    } else {
      showToast(res.error ?? "Contact not found", "error");
      navigate("/contacts");
    }
  }

  async function loadNotes() {
    if (!id) return;
    const res = await contactNotesApi.list(Number(id));
    if (res.data) setNotes(res.data.notes);
  }

  async function loadImportantDates() {
    if (!id) return;
    const res = await contactImportantDatesApi.list(Number(id));
    if (res.data) setImportantDates(res.data.importantDates);
  }

  useEffect(() => {
    loadContact();
    loadNotes();
    loadImportantDates();
    organizationsApi.list({ limit: 100 }).then((res) => res.data && setOrganizations(res.data.organizations));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function startEditing() {
    if (!contact) return;
    form.reset({
      firstName: contact.firstName,
      lastName: contact.lastName,
      email: contact.email ?? "",
      phone: contact.phone ?? "",
      position: contact.position ?? "",
      organizationId: contact.organizationId ?? undefined,
      notes: contact.notes ?? "",
      tags: contact.tags,
      status: contact.status,
      relationship: contact.relationship ?? undefined,
      birthday: contact.birthday ?? "",
      howWeMet: contact.howWeMet ?? "",
    });
    setIsEditing(true);
  }

  async function onSubmit(values: ContactFormValues) {
    if (!contact) return;
    const res = await contactsApi.update(contact.id, values);
    if (res.data) {
      showToast("Contact updated", "success");
      setIsEditing(false);
      loadContact();
    } else {
      showToast(res.error ?? "Failed to update contact", "error");
    }
  }

  if (!contact) return <LoadingPage />;

  const isPersonal = contact.category === "personal";

  return (
    <div className="grid gap-6">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-sm" onClick={() => navigate("/contacts")}>
          <ArrowLeft />
        </Button>
        <h1 className="text-2xl font-semibold">
          {contact.firstName} {contact.lastName}
        </h1>
        {isPersonal ? (
          contact.relationship && <RelationshipBadge relationship={contact.relationship} />
        ) : (
          <ContactStatusBadge status={contact.status} />
        )}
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
                    name="firstName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>First name</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="lastName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Last name</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input type="email" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Phone</FormLabel>
                        <FormControl>
                          <Input {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                {isPersonal ? (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="relationship"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Relationship</FormLabel>
                            <FormControl>
                              <RelationshipSelect
                                value={field.value ?? ""}
                                onValueChange={(v) => field.onChange(v || undefined)}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="birthday"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Birthday</FormLabel>
                            <FormControl>
                              <Input type="date" {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <FormField
                      control={form.control}
                      name="howWeMet"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>How we met</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="position"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Position</FormLabel>
                            <FormControl>
                              <Input {...field} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="status"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Status</FormLabel>
                            <FormControl>
                              <ContactStatusSelect
                                value={field.value}
                                onValueChange={(v) => field.onChange(v || "all_good")}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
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
                                <SelectValue placeholder="No organization" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="">No organization</SelectItem>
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
                  </>
                )}
                <FormField
                  control={form.control}
                  name="tags"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Tags</FormLabel>
                      <FormControl>
                        <TagInput value={field.value ?? []} onChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="notes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Notes</FormLabel>
                      <FormControl>
                        <Textarea rows={3} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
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
                <dt className="text-muted-foreground">Email</dt>
                <dd>{contact.email ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Phone</dt>
                <dd>{contact.phone ?? "—"}</dd>
              </div>
              {isPersonal ? (
                <>
                  <div>
                    <dt className="text-muted-foreground">Birthday</dt>
                    <dd>{contact.birthday ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">How we met</dt>
                    <dd>{contact.howWeMet ?? "—"}</dd>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <dt className="text-muted-foreground">Position</dt>
                    <dd>{contact.position ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Organization</dt>
                    <dd>{contact.organizationName ?? "—"}</dd>
                  </div>
                </>
              )}
              <div className="col-span-2">
                <dt className="text-muted-foreground">Tags</dt>
                <dd>{contact.tags.join(", ") || "—"}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-muted-foreground">Notes</dt>
                <dd className="whitespace-pre-wrap">{contact.notes ?? "—"}</dd>
              </div>
            </dl>
          )}
        </CardContent>
      </Card>

      {isPersonal && (
        <Card>
          <CardHeader>
            <CardTitle>Important Dates</CardTitle>
          </CardHeader>
          <CardContent>
            <ImportantDatesPanel
              dates={importantDates}
              onAdd={async (label, date) => {
                const res = await contactImportantDatesApi.create({ contactId: contact.id, label, date });
                if (res.data) loadImportantDates();
                return res;
              }}
              onDelete={async (dateId) => {
                const res = await contactImportantDatesApi.remove(dateId);
                if (res.data) loadImportantDates();
                return res;
              }}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Notes</CardTitle>
        </CardHeader>
        <CardContent>
          <NotesPanel
            notes={notes}
            onAdd={async (content) => {
              const res = await contactNotesApi.create(contact.id, content);
              if (res.data) loadNotes();
              return res;
            }}
            onUpdate={async (noteId, content) => {
              const res = await contactNotesApi.update(noteId, content);
              if (res.data) loadNotes();
              return res;
            }}
            onDelete={async (noteId) => {
              const res = await contactNotesApi.remove(noteId);
              if (res.data) loadNotes();
              return res;
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
