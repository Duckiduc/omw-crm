import { useState } from "react";
import { Merge, Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/hooks/useEditor";
import { useConfirm } from "@/hooks/useConfirm";
import { useAction } from "@/hooks/useData";
import type { RecordKind, Records } from "@/contexts/EditorContext";
import { api } from "@/lib/api";
import { MergeDialog } from "./MergeDialog";

const PATHS: Record<RecordKind, string> = {
  organization: "/organizations",
  contact: "/contacts",
  deal: "/deals",
  activity: "/activities",
};

/** Edit, merge and delete, for people who may change the record. */
export function RecordActions<K extends RecordKind>({ kind, record, name }: { kind: K; record: Records[K]; name: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { edit } = useEditor();
  const { run, busy } = useAction();
  const [merging, setMerging] = useState(false);

  async function remove() {
    if (!(await confirm({ title: t("common.confirmDelete", { name }), description: t(`${kind}.deleteDetail`) }))) return;
    // Leaves first: the page would otherwise reload a record that is gone.
    const done = await run(async () => {
      await api.delete(`${PATHS[kind]}/${record.id}`);
      navigate(PATHS[kind], { replace: true });
      return true;
    }, t("common.deleted"));
    return done;
  }

  return (
    <>
      <Button onClick={() => edit(kind, { record })}>
        <Pencil />
        {t("common.edit")}
      </Button>
      {(kind === "organization" || kind === "contact") && (
        <Button variant="outline" onClick={() => setMerging(true)}>
          <Merge />
          {t("merge.button")}
        </Button>
      )}
      <Button variant="outline" size="icon" aria-label={t("common.delete")} title={t("common.delete")} disabled={busy} onClick={remove}>
        <Trash2 />
      </Button>
      {merging && (kind === "organization" || kind === "contact") && (
        <MergeDialog kind={kind} id={record.id} name={name} onClose={() => setMerging(false)} />
      )}
    </>
  );
}
