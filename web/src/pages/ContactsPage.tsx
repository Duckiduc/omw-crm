import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { LayoutGrid, List, Pencil, Plus, Share2, Trash2, Upload } from "lucide-react";
import { FilterPills, Pager, SearchField, useStoredView, ViewToggle } from "@/components/PageControls";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { ContactCard } from "@/components/domain/ContactCard";
import { ImportContactsDialog } from "@/components/domain/ImportContactsDialog";
import { ShareModal } from "@/components/domain/ShareModal";
import { DatePicker } from "@/components/domain/DatePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import { withCurrent } from "@/lib/options";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import { useContactMode } from "@/hooks/useContactMode";
import { CONTACT_STATUS_OPTIONS } from "@/lib/contactStatus";
import { formatCalendarDate } from "@/lib/dashboard";
import { CHECK_IN_FREQUENCY_OPTIONS } from "@/lib/checkInFrequency";
import type { Contact, ContactStatus } from "@/lib/types/contact";
import type { Organization } from "@/lib/types/organization";

const VIEWS = [
  { value: "cards", label: "Cards", icon: LayoutGrid },
  { value: "list", label: "List", icon: List },
] as const;
const VIEW_NAMES = VIEWS.map((v) => v.value);

const STATUS_FILTERS = [{ value: "" as const, label: "All" }, ...CONTACT_STATUS_OPTIONS.map(({ value, label }) => ({ value, label }))];

const contactFormSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required"),
  lastName: z.string().trim(),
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
  const { mode, setMode } = useContactMode();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ContactStatus | "">("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState<number | null>(null);
  const [view, setView] = useStoredView("contacts", VIEW_NAMES);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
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
      status: (mode === "professional" && status) || undefined,
      category: mode,
    });
    if (res.data) {
      setContacts(res.data.contacts);
      setTotalPages(res.data.pagination.totalPages);
      setTotal(res.data.pagination.total);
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
      ? await contactsApi.update(editingContact.id, { ...values, organizationId: values.organizationId ?? null })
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

  const filtered = search !== "" || (mode === "professional" && status !== "");

  function renderActions(contact: Contact) {
    const name = `${contact.firstName} ${contact.lastName}`;
    return (
      <div className="flex justify-end gap-1">
        {!contact.isSharedWithMe && (
          <Button variant="ghost" size="icon-sm" aria-label={`Share ${name}`} title="Share" onClick={() => setSharingContact(contact)}>
            <Share2 />
          </Button>
        )}
        {contact.permission !== "read" && (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${name}`} title="Edit" onClick={() => openEditDialog(contact)}>
            <Pencil />
          </Button>
        )}
        {!contact.isSharedWithMe && (
          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${name}`} title="Delete" onClick={() => handleDelete(contact)}>
            <Trash2 />
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-sm">
            {total === null ? "\u00a0" : `${total} ${total === 1 ? "person" : "people"}${filtered ? " found" : ""}`}
          </p>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
            {mode === "personal" ? "Personal contacts" : "Contacts"}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ViewToggle options={[...VIEWS]} value={view} onChange={setView} />
          <Button size="lg" variant="outline" onClick={() => setImportOpen(true)}>
            <Upload /> Import
          </Button>
          <Button size="lg" onClick={openCreateDialog}>
            <Plus /> Add contact
          </Button>
        </div>
      </div>

      <section className="bg-panel min-w-0 rounded-[2rem] p-5 md:p-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <SearchField
            label="Search contacts"
            value={search}
            onChange={(value) => {
              setPage(1);
              setSearch(value);
            }}
          />
          {mode === "professional" && (
            <FilterPills
              label="Filter by status"
              options={STATUS_FILTERS}
              value={status}
              onChange={(value) => {
                setPage(1);
                setStatus(value);
              }}
            />
          )}
        </div>

        {isLoading && contacts.length === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="bg-tile h-52 rounded-[2rem]" />
            ))}
          </div>
        ) : contacts.length === 0 ? (
          <div className="grid justify-items-center gap-3 py-16 text-center">
            <p className="text-muted-foreground text-sm">
              {filtered ? "No contacts match your search and filters." : "People you add will show up here."}
            </p>
            {!filtered && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={openCreateDialog}>
                  <Plus /> Add contact
                </Button>
                <Button variant="outline" onClick={() => setImportOpen(true)}>
                  <Upload /> Import contacts
                </Button>
              </div>
            )}
          </div>
        ) : view === "cards" ? (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {contacts.map((contact) => (
              <ContactCard key={contact.id} contact={contact} actions={renderActions(contact)} />
            ))}
          </ul>
        ) : (
          <div className="bg-tile rounded-[2rem] py-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>{mode === "personal" ? "Relationship" : "Organization"}</TableHead>
                  <TableHead>{mode === "personal" ? "Birthday" : "Status"}</TableHead>
                  <TableHead>Tags</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {contacts.map((contact) => (
                  <TableRow key={contact.id}>
                    <TableCell className="font-medium">
                      <Link
                        to={`/contacts/${contact.id}`}
                        className="flex items-center gap-3 underline-offset-4 hover:underline"
                      >
                        <PersonAvatar
                          name={`${contact.firstName} ${contact.lastName}`}
                          photoUrl={contact.photoUrl}
                          className="size-9"
                        />
                        {contact.firstName} {contact.lastName}
                      </Link>
                    </TableCell>
                    <TableCell>{contact.email || "—"}</TableCell>
                    <TableCell>{contact.phone || "—"}</TableCell>
                    {mode === "personal" ? (
                      <>
                        <TableCell>
                          {contact.relationship ? <RelationshipBadge relationship={contact.relationship} /> : "—"}
                        </TableCell>
                        <TableCell>{contact.birthday ? formatCalendarDate(contact.birthday) : "—"}</TableCell>
                      </>
                    ) : (
                      <>
                        <TableCell>{contact.organizationName ?? "—"}</TableCell>
                        <TableCell>
                          <ContactStatusBadge status={contact.status} />
                        </TableCell>
                      </>
                    )}
                    <TableCell className="text-muted-foreground max-w-48 truncate text-xs">
                      {contact.tags.join(", ") || "—"}
                    </TableCell>
                    <TableCell>{renderActions(contact)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <Pager page={page} totalPages={totalPages} onChange={setPage} />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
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
                              {withCurrent<Pick<Organization, "id" | "name">>(
                                organizations,
                                editingContact?.organizationId && { id: editingContact.organizationId, name: editingContact.organizationName ?? "Current organization" },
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

      <ImportContactsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        defaultCategory={mode}
        onImported={(category) => {
          setSearch("");
          setStatus("");
          setPage(1);
          setMode(category);
          loadContacts();
          organizationsApi.list({ limit: 100 }).then((res) => {
            if (res.data) setOrganizations(res.data.organizations);
          });
        }}
      />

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
