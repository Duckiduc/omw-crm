import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { LayoutGrid, List, Pencil, Plus, Trash2 } from "lucide-react";
import { Pager, SearchField, useStoredView, ViewToggle } from "@/components/PageControls";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { OrganizationCard, WebsiteLink } from "@/components/domain/OrganizationCard";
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
import { organizationsApi } from "@/lib/api/organizations";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import type { Organization } from "@/lib/types/organization";

const VIEWS = [
  { value: "cards", label: "Cards", icon: LayoutGrid },
  { value: "list", label: "List", icon: List },
] as const;
const VIEW_NAMES = VIEWS.map((v) => v.value);

const organizationFormSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  industry: z.string().trim().optional(),
  website: z.string().trim().url().optional().or(z.literal("")),
  phone: z.string().trim().optional(),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  address: z.string().trim().optional(),
  notes: z.string().trim().optional(),
});

type OrganizationFormValues = z.infer<typeof organizationFormSchema>;

const EMPTY_FORM: OrganizationFormValues = {
  name: "",
  industry: "",
  website: "",
  phone: "",
  email: "",
  address: "",
  notes: "",
};

export default function OrganizationsPage() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const location = useLocation();
  const navigate = useNavigate();

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState<number | null>(null);
  const [view, setView] = useStoredView("organizations", VIEW_NAMES);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Organization | null>(null);

  const form = useForm<OrganizationFormValues>({
    resolver: zodResolver(organizationFormSchema),
    defaultValues: EMPTY_FORM,
  });

  const loadOrganizations = useCallback(async () => {
    setIsLoading(true);
    const res = await organizationsApi.list({ page, limit: 20, search });
    if (res.data) {
      setOrganizations(res.data.organizations);
      setTotalPages(res.data.pagination.totalPages);
      setTotal(res.data.pagination.total);
    } else {
      showToast(res.error ?? "Failed to load organizations", "error");
    }
    setIsLoading(false);
  }, [page, search, showToast]);

  useEffect(() => {
    loadOrganizations();
  }, [loadOrganizations]);

  useEffect(() => {
    if (location.state?.openForm) {
      openCreateDialog();
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  function openCreateDialog() {
    setEditingOrg(null);
    form.reset(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEditDialog(org: Organization) {
    setEditingOrg(org);
    form.reset({
      name: org.name,
      industry: org.industry ?? "",
      website: org.website ?? "",
      phone: org.phone ?? "",
      email: org.email ?? "",
      address: org.address ?? "",
      notes: org.notes ?? "",
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: OrganizationFormValues) {
    const res = editingOrg
      ? await organizationsApi.update(editingOrg.id, values)
      : await organizationsApi.create(values);

    if (res.data) {
      showToast(editingOrg ? "Organization updated" : "Organization created", "success");
      setDialogOpen(false);
      loadOrganizations();
    } else {
      showToast(res.error ?? "Failed to save organization", "error");
    }
  }

  async function handleDelete(org: Organization) {
    if (!(await confirm(`Delete ${org.name}?`))) return;
    const res = await organizationsApi.remove(org.id);
    if (res.data) {
      showToast("Organization deleted", "success");
      loadOrganizations();
    } else {
      showToast(res.error ?? "Failed to delete organization", "error");
    }
  }

  function renderActions(org: Organization) {
    return (
      <div className="flex justify-end gap-1">
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${org.name}`} title="Edit" onClick={() => openEditDialog(org)}>
          <Pencil />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${org.name}`} title="Delete" onClick={() => handleDelete(org)}>
          <Trash2 />
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-sm">
            {total === null
              ? "\u00a0"
              : `${total} ${total === 1 ? "organization" : "organizations"}${search ? " found" : ""}`}
          </p>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Organizations</h1>
        </div>
        <div className="flex items-center gap-2">
          <ViewToggle options={[...VIEWS]} value={view} onChange={setView} />
          <Button size="lg" onClick={openCreateDialog}>
            <Plus /> Add organization
          </Button>
        </div>
      </div>

      <section className="bg-panel min-w-0 rounded-[2rem] p-5 md:p-7">
        <div className="mb-5">
          <SearchField
            label="Search organizations"
            value={search}
            onChange={(value) => {
              setPage(1);
              setSearch(value);
            }}
          />
        </div>

        {isLoading && organizations.length === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="bg-tile h-48 rounded-[2rem]" />
            ))}
          </div>
        ) : organizations.length === 0 ? (
          <div className="grid justify-items-center gap-3 py-16 text-center">
            <p className="text-muted-foreground text-sm">
              {search ? "No organizations match your search." : "Organizations you add will show up here."}
            </p>
            {!search && (
              <Button onClick={openCreateDialog}>
                <Plus /> Add organization
              </Button>
            )}
          </div>
        ) : view === "cards" ? (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {organizations.map((org) => (
              <OrganizationCard
                key={org.id}
                organization={org}
                onOpen={() => openEditDialog(org)}
                actions={renderActions(org)}
              />
            ))}
          </ul>
        ) : (
          <div className="bg-tile rounded-[2rem] py-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Industry</TableHead>
                  <TableHead>Website</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Contacts</TableHead>
                  <TableHead>Deals</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {organizations.map((org) => (
                  <TableRow key={org.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-3">
                        <PersonAvatar name={org.name} className="size-9" />
                        {org.name}
                      </div>
                    </TableCell>
                    <TableCell>{org.industry || "—"}</TableCell>
                    <TableCell>{org.website ? <WebsiteLink url={org.website} /> : "—"}</TableCell>
                    <TableCell>{org.email || "—"}</TableCell>
                    <TableCell>{org.phone || "—"}</TableCell>
                    <TableCell className="tabular-nums">{org.contactCount ?? 0}</TableCell>
                    <TableCell className="tabular-nums">{org.dealCount ?? 0}</TableCell>
                    <TableCell>{renderActions(org)}</TableCell>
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
            <DialogTitle>{editingOrg ? "Edit organization" : "New organization"}</DialogTitle>
            <DialogDescription>
              {editingOrg ? "Update this organization's details." : "Add a new organization."}
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="industry"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Industry</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="website"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Website</FormLabel>
                      <FormControl>
                        <Input placeholder="https://" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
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
              </div>
              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Address</FormLabel>
                    <FormControl>
                      <Input {...field} />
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
                  {editingOrg ? "Save changes" : "Create organization"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
