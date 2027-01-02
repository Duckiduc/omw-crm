import { useMemo, useRef, useState, type DragEvent } from "react";
import { FileUp } from "lucide-react";
import { FilterPills, Pager } from "@/components/PageControls";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/useToast";
import { contactsApi } from "@/lib/api/contacts";
import type { ContactCategory, ImportPreview } from "@/lib/types/contact";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

const SOURCES = [
  { name: "Mac", steps: "In Contacts, select everyone, then File > Export > Export vCard." },
  { name: "Android", steps: "In Contacts, look for Export in the settings or the “Fix & manage” tab." },
  { name: "Google", steps: "On contacts.google.com, choose Export, then Google CSV or vCard." },
  {
    name: "LinkedIn",
    steps: "Settings > Data privacy > Get a copy of your data > Connections. Unzip it and use Connections.csv.",
  },
];

const CATEGORIES: { value: ContactCategory; label: string }[] = [
  { value: "professional", label: "Professional" },
  { value: "personal", label: "Personal" },
];

type Filter = "" | "new" | "duplicate";

function people(count: number): string {
  return `${count} ${count === 1 ? "contact" : "contacts"}`;
}

interface ImportContactsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCategory: ContactCategory;
  onImported: (category: ContactCategory) => void;
}

export function ImportContactsDialog({ open, onOpenChange, ...props }: ImportContactsDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="sm:max-w-2xl">
        {/* Mounted only while open, so each import starts fresh. */}
        <ImportSteps {...props} busy={busy} setBusy={setBusy} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ImportSteps({
  defaultCategory,
  onImported,
  onClose,
  busy,
  setBusy,
}: Pick<ImportContactsDialogProps, "defaultCategory" | "onImported"> & {
  onClose: () => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const { showToast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [category, setCategory] = useState(defaultCategory);
  // Until someone ticks the box, it follows the category: phone contacts would add a lot of clutter.
  const [organizationsChoice, setOrganizationsChoice] = useState<boolean | null>(null);
  const createOrganizations = organizationsChoice ?? category === "professional";
  const [filter, setFilter] = useState<Filter>("");
  const [page, setPage] = useState(1);

  const rows = useMemo(() => (preview?.contacts ?? []).map((contact, index) => ({ contact, index })), [preview]);
  const duplicates = rows.filter((row) => row.contact.duplicate).length;
  const visible = rows.filter((row) => !filter || (filter === "duplicate") === (row.contact.duplicate !== null));
  const pageRows = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const visibleSelected = visible.filter((row) => selected.has(row.index)).length;

  async function readFile(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    const res = await contactsApi.previewImport(file);
    setBusy(false);
    if (!res.data) {
      setError(res.error ?? "This file couldn't be read.");
    } else if (res.data.contacts.length === 0) {
      setError("This file has no contacts with a name.");
    } else {
      setPreview(res.data);
      setSelected(new Set(res.data.contacts.flatMap((contact, index) => (contact.duplicate ? [] : [index]))));
      setFilter("");
      setPage(1);
    }
  }

  function toggle(indexes: number[], checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const index of indexes) {
        if (checked) next.add(index);
        else next.delete(index);
      }
      return next;
    });
  }

  async function runImport() {
    setBusy(true);
    setError(null);
    const contacts = rows
      .filter((row) => selected.has(row.index))
      .map(({ contact: { duplicate: _duplicate, ...contact } }) => contact);
    const res = await contactsApi.import({ category, createOrganizations, contacts });
    setBusy(false);
    if (!res.data) {
      setError(res.error ?? "The contacts couldn't be imported.");
      return;
    }
    const { imported, organizationsCreated } = res.data;
    showToast(
      `Imported ${people(imported)}${
        organizationsCreated > 0
          ? ` and added ${organizationsCreated} ${organizationsCreated === 1 ? "organization" : "organizations"}`
          : ""
      }`,
      "success",
    );
    onImported(category);
    onClose();
  }

  const errorMessage = error && (
    <p role="alert" className="text-destructive text-sm">
      {error}
    </p>
  );

  if (!preview) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Import contacts</DialogTitle>
          <DialogDescription>Add people from a vCard (.vcf) or CSV file. You can review them before saving.</DialogDescription>
        </DialogHeader>
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
          onDragOver={(e: DragEvent) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e: DragEvent) => {
            e.preventDefault();
            setDragging(false);
            readFile(e.dataTransfer.files[0]);
          }}
          className={cn(
            "bg-panel hover:border-primary focus-visible:ring-ring/50 grid justify-items-center gap-2 rounded-[2rem] border-2 border-dashed px-4 py-10 text-center outline-none focus-visible:ring-3",
            dragging && "border-primary",
          )}
        >
          <FileUp className="text-muted-foreground size-7" />
          <span className="font-medium">{busy ? "Reading file…" : "Choose a file or drop it here"}</span>
          <span className="text-muted-foreground text-xs">.vcf or .csv, up to 50 MB</span>
        </button>
        <input
          ref={fileInput}
          type="file"
          aria-label="Contacts file"
          accept=".vcf,.csv,text/vcard,text/x-vcard,text/csv,text/comma-separated-values"
          className="hidden"
          onChange={(e) => {
            readFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {errorMessage}
        <div className="grid gap-2 px-1 pb-1">
          <h3 className="font-medium">Where to get the file</h3>
          <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
            {SOURCES.map((source) => (
              <div key={source.name} className="contents">
                <dt className="font-medium">{source.name}</dt>
                <dd className="text-muted-foreground">{source.steps}</dd>
              </div>
            ))}
          </dl>
        </div>
      </>
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Review {people(rows.length)}</DialogTitle>
        <DialogDescription>
          {duplicates > 0 ? "Possible duplicates aren't selected. Tick any you still want to add." : "Untick anyone you don't want to add."}
          {preview.skipped > 0 && ` ${preview.skipped} without a name ${preview.skipped === 1 ? "was" : "were"} left out.`}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-3">
        <FilterPills label="Import as" options={CATEGORIES} value={category} onChange={setCategory} />
        <label className="flex items-start gap-2.5 px-1">
          <Checkbox className="mt-0.5" checked={createOrganizations} onCheckedChange={setOrganizationsChoice} />
          <span>
            Add missing organizations
            <span className="text-muted-foreground block text-xs">
              If off, companies you don't have yet are written in the contact's notes.
            </span>
          </span>
        </label>
      </div>

      <div className="grid min-w-0 gap-2">
        {duplicates > 0 && (
          <FilterPills<Filter>
            label="Show"
            options={[
              { value: "", label: "All", count: rows.length },
              { value: "new", label: "New", count: rows.length - duplicates },
              { value: "duplicate", label: "Possible duplicates", count: duplicates },
            ]}
            value={filter}
            onChange={(value) => {
              setFilter(value);
              setPage(1);
            }}
          />
        )}
        <div className="bg-panel min-w-0 overflow-hidden rounded-[2rem]">
          <label className="flex items-center gap-3 border-b px-5 py-3 font-medium">
            <Checkbox
              checked={visible.length > 0 && visibleSelected === visible.length}
              indeterminate={visibleSelected > 0 && visibleSelected < visible.length}
              onCheckedChange={(checked) => toggle(visible.map((row) => row.index), checked)}
            />
            Select all {visible.length}
          </label>
          <ul key={`${filter}-${page}`} className="max-h-72 divide-y overflow-y-auto">
            {pageRows.map(({ contact, index }) => (
              <li key={index}>
                <label className="flex items-start gap-3 px-5 py-2.5">
                  <Checkbox
                    className="mt-0.5"
                    checked={selected.has(index)}
                    onCheckedChange={(checked) => toggle([index], checked)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {contact.firstName} {contact.lastName}
                    </span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {[contact.position, contact.organization, contact.email, contact.phone].filter(Boolean).join(" · ") ||
                        "No other details"}
                    </span>
                    {contact.duplicate && <span className="block text-xs font-medium">{contact.duplicate}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <Pager page={page} totalPages={Math.ceil(visible.length / PAGE_SIZE)} onChange={setPage} />
      </div>

      {errorMessage}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setPreview(null)}>
          Choose another file
        </Button>
        <Button type="button" disabled={busy || selected.size === 0} onClick={runImport}>
          {busy ? "Importing…" : `Import ${people(selected.size)}`}
        </Button>
      </DialogFooter>
    </>
  );
}
