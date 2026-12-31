import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Columns3, List, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { FilterPills, Pager, SearchField, useStoredView, ViewToggle } from "@/components/PageControls";
import { Board } from "@/components/dashboard/Board";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { ShareModal } from "@/components/domain/ShareModal";
import { DatePicker } from "@/components/domain/DatePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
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
import { formatCalendarDate, formatDealTotal, isClosedStage, isDealOverdue } from "@/lib/dashboard";
import { buildDealColumns } from "@/lib/dealColumns";
import { moveDeal } from "@/lib/moveDeal";
import { withCurrent } from "@/lib/options";
import { fetchAll, MAX_PAGE_SIZE } from "@/lib/fetchAll";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/useToast";
import { useConfirm } from "@/hooks/useConfirm";
import type { Deal, DealStage } from "@/lib/types/deal";
import type { Organization } from "@/lib/types/organization";
import type { Contact } from "@/lib/types/contact";

const VIEWS = [
  { value: "board", label: "Board", icon: Columns3 },
  { value: "list", label: "List", icon: List },
] as const;
const VIEW_NAMES = VIEWS.map((v) => v.value);
const ROWS_PER_PAGE = 20;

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
  const [view, setView] = useStoredView("deals", VIEW_NAMES);
  const latestLoad = useRef(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [sharingDeal, setSharingDeal] = useState<Deal | null>(null);

  const form = useForm<DealFormValues>({
    resolver: zodResolver(dealFormSchema),
    defaultValues: EMPTY_FORM,
  });

  // Everything is loaded at once: the board needs every deal, and searching stays instant.
  const loadDeals = useCallback(async () => {
    const load = ++latestLoad.current;
    try {
      const all = await fetchAll((page) => dealsApi.list({ page, limit: MAX_PAGE_SIZE }), (r) => r.deals);
      if (load === latestLoad.current) setDeals(all);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Failed to load deals", "error");
    }
    if (load === latestLoad.current) setIsLoading(false);
  }, [showToast]);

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
    } else if (location.state?.editDeal) {
      openEditDialog(location.state.editDeal as Deal);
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
      expectedCloseDate: deal.expected_close_date?.slice(0, 10) ?? "",
      probability: deal.probability,
      notes: deal.notes ?? "",
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: DealFormValues) {
    const res = editingDeal
      ? await dealsApi.update(editingDeal.id, {
          ...values,
          stageId: values.stageId ?? null,
          contactId: values.contactId ?? null,
          organizationId: values.organizationId ?? null,
        })
      : await dealsApi.create(values);
    if (res.data) {
      showToast(editingDeal ? "Deal updated" : "Deal created", "success");
      setDialogOpen(false);
      loadDeals();
    } else {
      showToast(res.error ?? "Failed to save deal", "error");
    }
  }

  async function handleMove(itemId: string, stageId: string) {
    const deal = deals.find((d) => `deal-${d.id}` === itemId);
    const stage = stages.find((s) => String(s.id) === stageId);
    if (!deal || !stage) return;
    const failure = await moveDeal(deal, stage, setDeals);
    showToast(failure ?? `Moved to ${stage.name}`, failure ? "error" : "success");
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

  const matching = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return deals;
    return deals.filter((d) =>
      [d.title, d.organization_name, d.contact_name].some((text) => text?.toLowerCase().includes(term)),
    );
  }, [deals, search]);
  const columns = useMemo(
    () => buildDealColumns({ stages, deals: matching, contacts, includeClosed: true, onSelect: openEditDialog }),
    // openEditDialog only uses stable setters and the form, so it doesn't need to rebuild the board.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stages, matching, contacts],
  );

  const open = deals.filter((d) => !isClosedStage(d.stage_name ?? ""));
  const inStage = stageFilter ? matching.filter((d) => String(d.stage_id) === stageFilter) : matching;
  const totalPages = Math.max(1, Math.ceil(inStage.length / ROWS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const rows = inStage.slice((currentPage - 1) * ROWS_PER_PAGE, currentPage * ROWS_PER_PAGE);
  const photos = new Map(contacts.map((c) => [c.id, c.photoUrl]));

  const stageOptions = withCurrent(
    stages,
    editingDeal?.stage_id ? { id: editingDeal.stage_id, name: editingDeal.stage_name ?? "Current stage", order_index: 0 } : null,
  );
  const organizationOptions = withCurrent<Pick<Organization, "id" | "name">>(
    organizations,
    editingDeal?.organization_id
      ? { id: editingDeal.organization_id, name: editingDeal.organization_name ?? "Current organization" }
      : null,
  );
  const contactOptions = withCurrent(
    contacts.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}` })),
    editingDeal?.contact_id ? { id: editingDeal.contact_id, name: editingDeal.contact_name ?? "Current contact" } : null,
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-sm">
            {isLoading
              ? "\u00a0"
              : `${open.length} open ${open.length === 1 ? "deal" : "deals"}${open.length > 0 ? ` worth ${formatDealTotal(open)}` : ""}`}
          </p>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Deals</h1>
        </div>
        <div className="flex items-center gap-2">
          <ViewToggle options={[...VIEWS]} value={view} onChange={setView} />
          <Button size="lg" onClick={openCreateDialog}>
            <Plus /> Add deal
          </Button>
        </div>
      </div>

      <section className="bg-panel min-w-0 rounded-[2rem] p-5 md:p-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <SearchField
            label="Search deals"
            value={search}
            onChange={(value) => {
              setPage(1);
              setSearch(value);
            }}
          />
          {view === "list" && (
            <FilterPills
              label="Filter by stage"
              options={[
                { value: "", label: "All", count: matching.length },
                ...stages.map((stage) => ({
                  value: String(stage.id),
                  label: stage.name,
                  count: matching.filter((d) => d.stage_id === stage.id).length,
                })),
              ]}
              value={stageFilter}
              onChange={(value) => {
                setPage(1);
                setStageFilter(value);
              }}
            />
          )}
        </div>

        {view === "board" ? (
          <Board
            columns={isLoading ? null : columns}
            limit={Infinity}
            onMove={handleMove}
            linkCaption="Lines join open deals with the same client in neighbouring stages. Dashed red means one of them is past its close date."
          />
        ) : isLoading ? (
          <Skeleton className="bg-tile h-80 rounded-[2rem]" />
        ) : rows.length === 0 ? (
          <div className="grid justify-items-center gap-3 py-16 text-center">
            <p className="text-muted-foreground text-sm">
              {deals.length > 0 ? "No deals match your search and filters." : "Deals you add will show up here."}
            </p>
            {deals.length === 0 && (
              <Button onClick={openCreateDialog}>
                <Plus /> Add deal
              </Button>
            )}
          </div>
        ) : (
          <div className="bg-tile rounded-[2rem] py-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Deal</TableHead>
                  <TableHead>Value</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Organization</TableHead>
                  <TableHead>Closes</TableHead>
                  <TableHead>Probability</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((deal) => {
                  const overdue = !isClosedStage(deal.stage_name ?? "") && isDealOverdue(deal);
                  return (
                    <TableRow key={deal.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <PersonAvatar
                            name={deal.contact_name ?? deal.organization_name ?? deal.title}
                            photoUrl={deal.contact_id === null ? null : photos.get(deal.contact_id)}
                            className="size-9"
                          />
                          <div>
                            <div className="max-w-64 truncate font-medium">{deal.title}</div>
                            {deal.contact_name && (
                              <div className="text-muted-foreground text-xs">{deal.contact_name}</div>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {deal.currency} {Number(deal.value).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        {deal.stage_name ? <Badge variant="secondary">{deal.stage_name}</Badge> : "—"}
                      </TableCell>
                      <TableCell>{deal.organization_name ?? "—"}</TableCell>
                      <TableCell className={cn(overdue && "text-alert-text")}>
                        {deal.expected_close_date
                          ? `${formatCalendarDate(deal.expected_close_date)}${overdue ? " (overdue)" : ""}`
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <div aria-hidden className="bg-muted h-1.5 w-16 overflow-hidden rounded-full">
                            <div className="bg-info h-full rounded-full" style={{ width: `${deal.probability}%` }} />
                          </div>
                          <span className="tabular-nums">{deal.probability}%</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          {!deal.is_shared_with_me && (
                            <Button variant="ghost" size="icon-sm" aria-label={`Share ${deal.title}`} title="Share" onClick={() => setSharingDeal(deal)}>
                              <Share2 />
                            </Button>
                          )}
                          {deal.permissions !== "read" && (
                            <Button variant="ghost" size="icon-sm" aria-label={`Edit ${deal.title}`} title="Edit" onClick={() => openEditDialog(deal)}>
                              <Pencil />
                            </Button>
                          )}
                          {!deal.is_shared_with_me && (
                            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${deal.title}`} title="Delete" onClick={() => handleDelete(deal)}>
                              <Trash2 />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {view === "list" && <Pager page={currentPage} totalPages={totalPages} onChange={setPage} />}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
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
                            {stageOptions.map((stage) => (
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
                            {organizationOptions.map((org) => (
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
                            {contactOptions.map((contact) => (
                              <SelectItem key={contact.id} value={String(contact.id)}>
                                {contact.name}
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
                {editingDeal && !editingDeal.is_shared_with_me && (
                  <div className="flex gap-2 sm:mr-auto">
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => {
                        setDialogOpen(false);
                        handleDelete(editingDeal);
                      }}
                    >
                      <Trash2 /> Delete
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setDialogOpen(false);
                        setSharingDeal(editingDeal);
                      }}
                    >
                      <Share2 /> Share
                    </Button>
                  </div>
                )}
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
