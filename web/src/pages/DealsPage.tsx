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
import { Badge } from "@/components/ui/badge";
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
import { dealsApi } from "@/lib/api/deals";
import { organizationsApi } from "@/lib/api/organizations";
import { contactsApi } from "@/lib/api/contacts";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import type { Deal, DealStage } from "@/lib/types/deal";
import type { Organization } from "@/lib/types/organization";
import type { Contact } from "@/lib/types/contact";

const dealFormSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  value: z.number().min(0).optional(),
  stageId: z.number().int().optional(),
  contactId: z.number().int().optional(),
  organizationId: z.number().int().optional(),
  expectedCloseDate: z.string().trim().optional(),
  probability: z.number().int().min(0).max(100).optional(),
  notes: z.string().trim().optional(),
});

type DealFormValues = z.infer<typeof dealFormSchema>;

const EMPTY_FORM: DealFormValues = {
  title: "",
  value: 0,
  stageId: undefined,
  contactId: undefined,
  organizationId: undefined,
  expectedCloseDate: "",
  probability: 0,
  notes: "",
};

export default function DealsPage() {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const location = useLocation();
  const navigate = useNavigate();

  const [deals, setDeals] = useState<Deal[]>([]);
  const [stages, setStages] = useState<DealStage[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [sharingDeal, setSharingDeal] = useState<Deal | null>(null);

  const form = useForm<DealFormValues>({
    resolver: zodResolver(dealFormSchema),
    defaultValues: EMPTY_FORM,
  });

  const loadDeals = useCallback(async () => {
    setIsLoading(true);
    const res = await dealsApi.list({
      page,
      limit: 20,
      search,
      stageId: stageFilter ? Number(stageFilter) : undefined,
    });
    if (res.data) {
      setDeals(res.data.deals);
      setTotalPages(res.data.pagination.totalPages);
    } else {
      showToast(res.error ?? "Failed to load deals", "error");
    }
    setIsLoading(false);
  }, [page, search, stageFilter, showToast]);

  useEffect(() => {
    loadDeals();
  }, [loadDeals]);

  useEffect(() => {
    dealsApi.stages().then((res) => res.data && setStages(res.data));
    organizationsApi.list({ limit: 100 }).then((res) => res.data && setOrganizations(res.data.organizations));
    contactsApi.list({ limit: 100 }).then((res) => res.data && setContacts(res.data.contacts));
  }, []);

  useEffect(() => {
    if (location.state?.openForm) {
      openCreateDialog();
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  function openCreateDialog() {
    setEditingDeal(null);
    form.reset(EMPTY_FORM);
    setDialogOpen(true);
  }

  function openEditDialog(deal: Deal) {
    setEditingDeal(deal);
    form.reset({
      title: deal.title,
      value: Number(deal.value),
      stageId: deal.stage_id ?? undefined,
      contactId: deal.contact_id ?? undefined,
      organizationId: deal.organization_id ?? undefined,
      expectedCloseDate: deal.expected_close_date ?? "",
      probability: deal.probability,
      notes: deal.notes ?? "",
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: DealFormValues) {
    const res = editingDeal ? await dealsApi.update(editingDeal.id, values) : await dealsApi.create(values);
    if (res.data) {
      showToast(editingDeal ? "Deal updated" : "Deal created", "success");
      setDialogOpen(false);
      loadDeals();
    } else {
      showToast(res.error ?? "Failed to save deal", "error");
    }
  }

  async function handleDelete(deal: Deal) {
    if (!(await confirm(`Delete "${deal.title}"?`))) return;
    const res = await dealsApi.remove(deal.id);
    if (res.data) {
      showToast("Deal deleted", "success");
      loadDeals();
    } else {
      showToast(res.error ?? "Failed to delete deal", "error");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Deals</h1>
        <Button onClick={openCreateDialog}>
          <Plus /> Add deal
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
            placeholder="Search deals..."
            className="pl-8"
          />
        </div>
        <div className="w-44">
          <Select
            value={stageFilter}
            onValueChange={(v) => {
              setPage(1);
              setStageFilter(v ?? "");
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="All stages" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All stages</SelectItem>
              {stages.map((stage) => (
                <SelectItem key={stage.id} value={String(stage.id)}>
                  {stage.name}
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
          ) : deals.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">No deals found.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Value</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Organization</TableHead>
                  <TableHead>Probability</TableHead>
                  <TableHead className="w-20" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {deals.map((deal) => (
                  <TableRow key={deal.id}>
                    <TableCell className="font-medium">{deal.title}</TableCell>
                    <TableCell>
                      {deal.currency} {Number(deal.value).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      {deal.stage_name && <Badge variant="secondary">{deal.stage_name}</Badge>}
                    </TableCell>
                    <TableCell>{deal.organization_name ?? "—"}</TableCell>
                    <TableCell>{deal.probability}%</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon-sm" onClick={() => setSharingDeal(deal)}>
                          <Share2 />
                        </Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => openEditDialog(deal)}>
                          <Pencil />
                        </Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => handleDelete(deal)}>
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
            <DialogTitle>{editingDeal ? "Edit deal" : "New deal"}</DialogTitle>
            <DialogDescription>
              {editingDeal ? "Update this deal's details." : "Add a new deal to your pipeline."}
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Title</FormLabel>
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
                  name="value"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Value</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={field.value ?? ""}
                          onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : undefined)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="probability"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Probability (%)</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          value={field.value ?? ""}
                          onChange={(e) => field.onChange(e.target.value ? Number(e.target.value) : undefined)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="stageId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Stage</FormLabel>
                      <FormControl>
                        <Select
                          value={field.value ? String(field.value) : ""}
                          onValueChange={(v) => field.onChange(v ? Number(v) : undefined)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select stage" />
                          </SelectTrigger>
                          <SelectContent>
                            {stages.map((stage) => (
                              <SelectItem key={stage.id} value={String(stage.id)}>
                                {stage.name}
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
                  name="expectedCloseDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Expected close date</FormLabel>
                      <FormControl>
                        <DatePicker value={field.value ?? ""} onChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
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
              </div>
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
                  {editingDeal ? "Save changes" : "Create deal"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {sharingDeal && (
        <ShareModal
          open={!!sharingDeal}
          onOpenChange={(open) => !open && setSharingDeal(null)}
          resourceType="deal"
          resourceId={sharingDeal.id}
          resourceLabel={sharingDeal.title}
        />
      )}
    </div>
  );
}
