import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Search, Pencil, Trash2, Share2 } from "lucide-react";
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
import { ContactStatusBadge, ContactStatusSelect } from "@/components/domain/ContactStatus";
import { RelationshipBadge, RelationshipSelect } from "@/components/domain/Relationship";
import { TagInput } from "@/components/domain/TagInput";
import { contactsApi } from "@/lib/api/contacts";
import { organizationsApi } from "@/lib/api/organizations";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import { useContactMode } from "@/hooks/useContactMode";
import { CHECK_IN_FREQUENCY_OPTIONS } from "@/lib/checkInFrequency";
import type { Contact, ContactStatus } from "@/lib/types/contact";
import type { Organization } from "@/lib/types/organization";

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
  category: z.enum(["personal", "professional"]),
  relationship: z.enum(["family", "friend", "partner", "acquaintance", "other"]).optional(),
  birthday: z.string().trim().optional(),
  howWeMet: z.string().trim().optional(),
  checkInFrequencyDays: z.number().int().positive().optional().nullable(),
});

type ContactFormValues = z.infer<typeof contactFormSchema>;

function emptyForm(category: "personal" | "professional"): ContactFormValues {
  return {
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    position: "",
    organizationId: undefined,
    notes: "",
    tags: [],
    status: "all_good",
    category,
    relationship: undefined,
    birthday: "",
    howWeMet: "",
    checkInFrequencyDays: null,
  };
}

export default function ContactsPage() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const location = useLocation();
  const navigate = useNavigate();
  const { mode } = useContactMode();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ContactStatus | "">("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [sharingContact, setSharingContact] = useState<Contact | null>(null);

  const form = useForm<ContactFormValues>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: emptyForm(mode),
  });

  const loadContacts = useCallback(async () => {
    setIsLoading(true);
    const res = await contactsApi.list({
      page,
      limit: 20,
      search,
      status: status || undefined,
      category: mode,
    });
    if (res.data) {
      setContacts(res.data.contacts);
      setTotalPages(res.data.pagination.totalPages);
    } else {
      showToast(res.error ?? "Failed to load contacts", "error");
    }
    setIsLoading(false);
  }, [page, search, status, mode, showToast]);

  useEffect(() => {
    setPage(1);
  }, [mode]);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    organizationsApi.list({ limit: 100 }).then((res) => {
      if (res.data) setOrganizations(res.data.organizations);
    });
  }, []);

  useEffect(() => {
    if (location.state?.openForm) {
      openCreateDialog();
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  function openCreateDialog() {
    setEditingContact(null);
    form.reset(emptyForm(mode));
    setDialogOpen(true);
  }

  function openEditDialog(contact: Contact) {
    setEditingContact(contact);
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
      category: contact.category,
      relationship: contact.relationship ?? undefined,
      birthday: contact.birthday ?? "",
      howWeMet: contact.howWeMet ?? "",
      checkInFrequencyDays: contact.checkInFrequencyDays,
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: ContactFormValues) {
    const res = editingContact
      ? await contactsApi.update(editingContact.id, values)
      : await contactsApi.create(values);

    if (res.data) {
      showToast(editingContact ? "Contact updated" : "Contact created", "success");
      setDialogOpen(false);
      loadContacts();
    } else {
      showToast(res.error ?? "Failed to save contact", "error");
    }
  }

  async function handleDelete(contact: Contact) {
    if (!(await confirm(`Delete ${contact.firstName} ${contact.lastName}?`))) return;
    const res = await contactsApi.remove(contact.id);
    if (res.data) {
      showToast("Contact deleted", "success");
      loadContacts();
    } else {
      showToast(res.error ?? "Failed to delete contact", "error");
    }
  }

  const formCategory = form.watch("category");
  const isPersonalForm = formCategory === "personal";

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{mode === "personal" ? "Personal Contacts" : "Contacts"}</h1>
        <Button onClick={openCreateDialog}>
          <Plus /> Add contact
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search contacts..."
            className="pl-8"
          />
        </div>
        {mode === "professional" && (
          <div className="w-40">
            <ContactStatusSelect
              value={status}
              onValueChange={(v) => {
                setPage(1);
                setStatus(v);
              }}
            />
          </div>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="grid gap-2 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : contacts.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">No contacts found.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  {mode === "personal" ? (
                    <>
                      <TableHead>Relationship</TableHead>
                      <TableHead>Birthday</TableHead>
                    </>
                  ) : (
                    <>
                      <TableHead>Organization</TableHead>
                      <TableHead>Status</TableHead>
                    </>
                  )}
                  <TableHead>Tags</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((contact) => (
                  <TableRow
                    key={contact.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/contacts/${contact.id}`)}
                  >
                    <TableCell className="font-medium">
                      {contact.firstName} {contact.lastName}
                    </TableCell>
                    <TableCell>{contact.email ?? "—"}</TableCell>
                    <TableCell>{contact.phone ?? "—"}</TableCell>
                    {mode === "personal" ? (
                      <>
                        <TableCell>
                          {contact.relationship ? (
                            <RelationshipBadge relationship={contact.relationship} />
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>{contact.birthday ?? "—"}</TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell>{contact.organizationName ?? "—"}</TableCell>
                        <TableCell>
                          <ContactStatusBadge status={contact.status} />
                        </TableCell>
                      </>
                    )}
                    <TableCell className="text-muted-foreground text-xs">
                      {contact.tags.join(", ") || "—"}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon-sm" onClick={() => setSharingContact(contact)}>
                          <Share2 />
                        </Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => openEditDialog(contact)}>
                          <Pencil />
                        </Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(contact)}>
                          <Trash2 />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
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
            <DialogTitle>{editingContact ? "Edit contact" : "New contact"}</DialogTitle>
            <DialogDescription>
              {editingContact ? "Update this contact's details." : "Add a new contact to your CRM."}
            </DialogDescription>
          </DialogHeader>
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
              <FormField
                control={form.control}
                name="category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contact type</FormLabel>
                    <FormControl>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="professional">Professional</SelectItem>
                          <SelectItem value="personal">Personal</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {isPersonalForm ? (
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
                            <DatePicker value={field.value ?? ""} onChange={field.onChange} />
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
                  <FormField
                    control={form.control}
                    name="checkInFrequencyDays"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Check-in reminder</FormLabel>
                        <FormControl>
                          <Select
                            value={field.value ? String(field.value) : ""}
                            onValueChange={(v) => field.onChange(v ? Number(v) : null)}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="None" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="">None</SelectItem>
                              {CHECK_IN_FREQUENCY_OPTIONS.map((option) => (
                                <SelectItem key={option.value} value={option.value}>
                                  {option.label}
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
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {editingContact ? "Save changes" : "Create contact"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {sharingContact && (
        <ShareModal
          open={!!sharingContact}
          onOpenChange={(open) => !open && setSharingContact(null)}
          resourceType="contact"
          resourceId={sharingContact.id}
          resourceLabel={`${sharingContact.firstName} ${sharingContact.lastName}`}
        />
      )}
    </div>
  );
}
