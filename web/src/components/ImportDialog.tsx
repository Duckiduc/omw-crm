import { useMemo, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Choose } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { ImportList, useUndoImport } from "@/components/ImportList";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { formatDay } from "@/lib/format";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useContactMode } from "@/hooks/useContactMode";
import { errorText, refreshAll } from "@/hooks/useData";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import type { DuplicateReason } from "@/lib/types";

type Field =
  | "firstName" | "lastName" | "fullName" | "email" | "phone" | "position" | "organization" | "note" | "tags" | "birthday"
  | "name" | "legalName" | "siren" | "siret" | "vatNumber" | "activityCode" | "type" | "industry" | "website" | "address"
  | "postalCode" | "city" | "country" | "notes";
interface Issue {
  field: string;
  code: "missing_name" | "invalid_email" | "invalid_siren" | "invalid_siret" | "invalid_website" | "unknown_type";
  value?: string;
}
interface Row {
  line: number | null;
  values: Record<string, string | string[] | undefined>;
  issues: Issue[];
  duplicate: { id?: number; name: string; reason: DuplicateReason } | null;
}
interface Preview {
  columns: { header: string; field: Field | null; samples: string[] }[] | null;
  fields: Field[];
  rows: Row[];
  unusable: { line: number | null; issues: Issue[] }[];
}
interface Result {
  batchId: number;
  imported: number;
  organizationsCreated: number;
  objections: number;
}

const SHOWN = 100;

/** File, then columns and a preview, then the result with a way back. */
export function ImportDialog({ kind, onClose }: { kind: "contacts" | "organizations"; onClose: () => void }) {
  const { t } = useTranslation();
  const { mode } = useContactMode();
  const { undo, busy: undoing } = useUndoImport();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [withDuplicates, setWithDuplicates] = useState(false);
  const [createOrganizations, setCreateOrganizations] = useState(true);
  const [dataSource, setDataSource] = useState("");

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const read = (chosen: File, mapping?: (Field | null)[]) =>
    attempt(async () => {
      const form = new FormData();
      form.set("file", chosen);
      form.set("kind", kind);
      form.set("category", mode);
      if (mapping) form.set("mapping", JSON.stringify(mapping));
      setPreview(await api.post<Preview>("/imports/preview", form));
      setFile(chosen);
    });

  const chosen = useMemo(
    () => preview?.rows.filter((row) => withDuplicates || !row.duplicate) ?? [],
    [preview, withDuplicates],
  );
  const save = () =>
    attempt(async () => {
      const rows = chosen.map((row) => row.values);
      setResult(
        await api.post<Result>(
          "/imports",
          kind === "contacts"
            ? { kind, filename: file!.name, category: mode, createOrganizations, dataSource, rows }
            : { kind, filename: file!.name, rows },
        ),
      );
      refreshAll();
    });

  if (result) {
    return (
      <FormDialog title={t("import.done")} onClose={onClose}>
        <div role="status" className="grid gap-2">
          <p>{t(`import.imported_${kind}`, { count: result.imported, value: formatNumber(result.imported) })}</p>
          {result.organizationsCreated > 0 && <p>{t("import.organizationsCreated", { count: result.organizationsCreated })}</p>}
          {result.objections > 0 && <p>{t("import.objections", { count: result.objections })}</p>}
          <p className="text-muted-foreground">{t("import.undoDetail")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onClose}>{t("common.close")}</Button>
          <Button
            variant="outline"
            disabled={undoing}
            onClick={async () => {
              if (await undo(result.batchId)) onClose();
            }}
          >
            {t("import.undo")}
          </Button>
        </div>
      </FormDialog>
    );
  }

  const duplicates = preview?.rows.filter((row) => row.duplicate).length ?? 0;
  const problems = preview ? preview.rows.filter((row) => row.issues.length > 0).length + preview.unusable.length : 0;
  const fields = (preview?.columns ?? []).flatMap((column) => (column.field ? [column.field] : []));
  const shownFields: string[] =
    fields.length > 0 ? [...new Set(fields)].filter((f) => f !== "fullName") : ["email", "phone", "organization"];
  const nameOf = (row: Row) =>
    kind === "organizations" ? String(row.values.name) : `${row.values.firstName ?? ""} ${row.values.lastName ?? ""}`.trim();
  const others = shownFields.filter((f) => !["name", "firstName", "lastName"].includes(f)).slice(0, 6);
  // Rows that need a look come first.
  const listed = preview && [...preview.rows].sort((a, b) => weight(b) - weight(a)).slice(0, SHOWN);

  return (
    <FormDialog title={t(`import.title_${kind}`)} description={t("import.formats")} onClose={onClose} wide>
      <div className="grid gap-1.5">
        <Label htmlFor="import-file">{t("import.file")}</Label>
        <Input
          id="import-file"
          type="file"
          accept={kind === "contacts" ? ".csv,.txt,.xlsx,.vcf" : ".csv,.txt,.xlsx"}
          disabled={busy}
          onChange={(e) => {
            const next = e.target.files?.[0];
            if (next) void read(next);
          }}
        />
      </div>
      {busy && !preview && <p role="status">{t("common.loading")}</p>}
      {!busy && !preview && <ImportList recent />}
      {preview && (
        <>
          {preview.columns && (
            <fieldset className="grid gap-3" disabled={busy}>
              <legend className="mb-2 font-medium">{t("import.columns")}</legend>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {preview.columns.map((column, index) => (
                  <div key={index} className="bg-accent/60 grid gap-1.5 rounded-2xl p-3">
                    <span id={`column-${index}`} className="truncate font-medium" title={column.header}>
                      {column.header || t("import.column", { number: index + 1 })}
                    </span>
                    <span className="text-muted-foreground truncate text-xs">{column.samples.join(", ") || "–"}</span>
                    <Choose
                      aria-label={t("import.columnHolds", { column: column.header })}
                      value={column.field ?? ""}
                      emptyLabel={t("import.ignore")}
                      options={preview.fields.map((field) => ({ value: field, label: t(`field.${field}`) }))}
                      onChange={(field) =>
                        void read(file!, preview.columns!.map((c, i) => (i === index ? ((field || null) as Field | null) : c.field)))
                      }
                      className="bg-popover"
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          )}

          <div role="status" className="flex flex-wrap gap-2">
            <Badge variant="secondary">{t("import.rows", { count: preview.rows.length, value: formatNumber(preview.rows.length) })}</Badge>
            {duplicates > 0 && <Badge variant="secondary">{t("import.duplicates", { count: duplicates })}</Badge>}
            {problems > 0 && <Badge variant="destructive">{t("import.problems", { count: problems })}</Badge>}
          </div>

          {preview.unusable.length > 0 && (
            <p className="text-alert-text">
              {t("import.unusable", { count: preview.unusable.length })}{" "}
              {preview.unusable.some((row) => row.line) &&
                t("import.lines", { lines: preview.unusable.slice(0, 10).map((row) => row.line).filter(Boolean).join(", ") + (preview.unusable.length > 10 ? "…" : "") })}
            </p>
          )}

          {listed!.length > 0 && (
            <div data-scroller className="border-border max-h-72 overflow-auto rounded-2xl border" tabIndex={0} role="region" aria-label={t("import.preview")}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("import.line")}</TableHead>
                    <TableHead>{t("common.name")}</TableHead>
                    {others.map((field) => <TableHead key={field}>{t(`field.${field as Field}`)}</TableHead>)}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {listed!.map((row, index) => (
                    <TableRow key={index}>
                      <TableCell className="tabular-nums align-top">{row.line ?? index + 1}</TableCell>
                      <TableCell className="min-w-48 align-top whitespace-normal">
                        {nameOf(row)}
                        {row.duplicate && (
                          <span className="text-muted-foreground block text-xs">
                            {row.duplicate.id
                              ? t("import.looksLike", { name: row.duplicate.name, reason: t(`duplicate.${row.duplicate.reason}`) })
                              : t("import.repeated", { reason: t(`duplicate.${row.duplicate.reason}`) })}
                          </span>
                        )}
                        {row.issues.map((issue, i) => (
                          <span key={i} className="text-alert-text flex items-start gap-1 text-xs">
                            <TriangleAlert aria-hidden className="mt-0.5 size-3 shrink-0" />
                            {t(`issue.${issue.code}`, { value: issue.value ?? "" })}
                          </span>
                        ))}
                      </TableCell>
                      {others.map((field) => {
                        const value = row.values[field === "note" ? "notes" : field];
                        return (
                          <TableCell key={field} className="max-w-48 truncate align-top">
                            {Array.isArray(value) ? value.join(", ") : field === "birthday" && value ? formatDay(value) : value}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {preview.rows.length > SHOWN && <p className="text-muted-foreground text-xs">{t("import.firstRows", { count: SHOWN })}</p>}

          <div className="grid gap-3">
            {duplicates > 0 && (
              <Label>
                <Checkbox checked={withDuplicates} onCheckedChange={setWithDuplicates} />
                {t("import.withDuplicates", { count: duplicates })}
              </Label>
            )}
            {kind === "contacts" && mode === "professional" && (
              <>
                <Label>
                  <Checkbox checked={createOrganizations} onCheckedChange={setCreateOrganizations} />
                  {t("import.createOrganizations")}
                </Label>
                <div className="grid gap-1.5">
                  <Label htmlFor="import-source">{t("contact.dataSource")}</Label>
                  <Input id="import-source" value={dataSource} maxLength={255} placeholder={file?.name} onChange={(e) => setDataSource(e.target.value)} />
                  <p className="text-muted-foreground text-xs">{t("contact.dataSourceHint")}</p>
                </div>
              </>
            )}
          </div>
          <Button disabled={busy || chosen.length === 0} onClick={() => void save()}>
            {busy ? t("common.loading") : t(`import.confirm_${kind}`, { count: chosen.length, value: formatNumber(chosen.length) })}
          </Button>
        </>
      )}
    </FormDialog>
  );
}

const weight = (row: Row) => (row.issues.length > 0 ? 2 : 0) + (row.duplicate ? 1 : 0);
