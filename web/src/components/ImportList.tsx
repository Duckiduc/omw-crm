import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/hooks/useConfirm";
import { useAction, useLoad } from "@/hooks/useData";
import { api } from "@/lib/api";
import { formatMoment } from "@/lib/format";

interface Batch {
  id: number;
  kind: "contacts" | "organizations" | "sample";
  filename: string | null;
  count: number;
  createdAt: string;
  undoneAt: string | null;
  userName: string | null;
  canUndo: boolean;
}

export function useUndoImport() {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const undo = (id: number) =>
    run(
      () => api.post<{ removed: number; kept: number }>(`/imports/${id}/undo`),
      ({ kept }) => (kept > 0 ? t("import.undoneKept", { count: kept }) : t("import.undone")),
    );
  return { undo, busy };
}

/** Past imports, each with a way back for 7 days. `recent` shows only those that can still be undone. */
export function ImportList({ recent }: { recent?: boolean }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { undo, busy } = useUndoImport();
  const { data } = useLoad<Batch[]>("/imports");
  const batches = data?.filter((batch) => !recent || batch.canUndo) ?? [];
  if (batches.length === 0) return recent ? null : <p className="text-muted-foreground text-sm">{t("import.none")}</p>;
  return (
    <div>
      {recent && <h3 className="mb-2 text-sm font-medium">{t("import.recent")}</h3>}
      <ul className="grid gap-2">
        {batches.map((batch) => {
          const name = batch.kind === "sample" ? t("start.sample") : batch.filename || t(`import.title_${batch.kind}`);
          return (
            <li key={batch.id} className="bg-tile flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium break-all">{name}</p>
                <p className="text-muted-foreground text-xs">
                  {[formatMoment(batch.createdAt), batch.userName, batch.kind !== "sample" && t(`import.imported_${batch.kind}`, { count: batch.count, value: batch.count })]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {batch.undoneAt ? (
                <span className="text-muted-foreground text-xs">{t("import.wasUndone", { date: formatMoment(batch.undoneAt) })}</span>
              ) : (
                batch.canUndo && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    aria-label={`${t("import.undo")} – ${name}`}
                    onClick={async () => {
                      if (await confirm({ title: t("import.undoConfirm", { name }), description: t("import.undoConfirmDetail"), confirmLabel: t("import.undo") })) {
                        await undo(batch.id);
                      }
                    }}
                  >
                    {batch.kind === "sample" ? t("start.removeSample") : t("import.undo")}
                  </Button>
                )
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
