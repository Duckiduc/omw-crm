import { useState } from "react";
import { Archive, ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Form, SelectField, SubmitButton, TextField } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { DataState, Section } from "@/components/Page";
import { StageBadge } from "@/components/records/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { refreshAll, useAction, useLoad } from "@/hooks/useData";
import { api } from "@/lib/api";
import type { Stage, StageKind } from "@/lib/types";
import { AddButton } from "../OrganizationPage";

export function PipelineTab() {
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Stages />
      <LostReasons />
    </div>
  );
}

function Stages() {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const load = useLoad<Stage[]>("/deals/stages");
  const [editing, setEditing] = useState<Stage | "new" | null>(null);
  const [archiving, setArchiving] = useState<Stage | null>(null);

  function move(stages: Stage[], from: number, to: number) {
    const ids = stages.map((stage) => stage.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    void run(() => api.put("/deals/stages/order", { ids }));
  }
  return (
    <Section title={t("pipeline.stages")} action={<AddButton label={t("pipeline.addStage")} onClick={() => setEditing("new")} />}>
      <DataState load={load}>
        {(stages) => (
          <ol className="grid gap-2">
            {stages.map((stage, i) => (
              <li key={stage.id} className="bg-tile flex flex-wrap items-center gap-2 rounded-2xl p-3 text-sm">
                <div className="min-w-32 flex-1">
                  <p className="font-medium">{stage.name}</p>
                  {stage.kind === "open" && <p className="text-muted-foreground text-xs">{t("pipeline.probability", { value: stage.default_probability })}</p>}
                </div>
                <StageBadge name={t(`stageKind.${stage.kind}`)} kind={stage.kind} />
                <div className="flex">
                  <Button variant="ghost" size="icon-sm" disabled={busy || i === 0} aria-label={t("pipeline.moveUp", { name: stage.name })} onClick={() => move(stages, i, i - 1)}><ArrowUp /></Button>
                  <Button variant="ghost" size="icon-sm" disabled={busy || i === stages.length - 1} aria-label={t("pipeline.moveDown", { name: stage.name })} onClick={() => move(stages, i, i + 1)}><ArrowDown /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label={t("common.editNamed", { name: stage.name })} onClick={() => setEditing(stage)}><Pencil /></Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={stages.filter((s) => s.kind === stage.kind).length === 1}
                    aria-label={t("pipeline.archive", { name: stage.name })}
                    title={stages.filter((s) => s.kind === stage.kind).length === 1 ? t("errors.last_stage_of_kind") : undefined}
                    onClick={() => setArchiving(stage)}
                  >
                    <Archive />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </DataState>
      {editing && <StageDialog stage={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {archiving && <ArchiveDialog stage={archiving} others={load.data!.filter((s) => s.id !== archiving.id)} onClose={() => setArchiving(null)} />}
    </Section>
  );
}

function StageDialog({ stage, onClose }: { stage: Stage | null; onClose: () => void }) {
  const { t } = useTranslation();
  const form = useForm({
    defaultValues: { name: stage?.name ?? "", kind: (stage?.kind ?? "open") as StageKind, probability: String(stage?.default_probability ?? 50) },
  });
  const kind = form.watch("kind");
  return (
    <FormDialog title={stage ? stage.name : t("pipeline.addStage")} onClose={onClose}>
      <Form
        form={form}
        onSubmit={async (values) => {
          const body = { name: values.name, ...(kind === "open" ? { defaultProbability: Number(values.probability) } : {}) };
          if (stage) await api.put(`/deals/stages/${stage.id}`, body);
          else await api.post("/deals/stages", { ...body, kind });
          refreshAll();
          onClose();
        }}
      >
        <TextField name="name" label={t("common.name")} required autoFocus maxLength={100} />
        {!stage && (
          <SelectField name="kind" label={t("pipeline.kind")} hint={t("pipeline.kindHint")} options={(["open", "won", "lost"] as const).map((value) => ({ value, label: t(`stageKind.${value}`) }))} />
        )}
        {kind === "open" && <TextField name="probability" label={t("pipeline.defaultProbability")} type="number" min={0} max={100} required />}
        <SubmitButton busy={form.formState.isSubmitting} />
      </Form>
    </FormDialog>
  );
}

function ArchiveDialog({ stage, others, onClose }: { stage: Stage; others: Stage[]; onClose: () => void }) {
  const { t } = useTranslation();
  const form = useForm({ defaultValues: { moveTo: String(others.find((s) => s.kind === stage.kind)?.id ?? "") } });
  return (
    <FormDialog title={t("pipeline.archive", { name: stage.name })} description={t("pipeline.archiveDetail")} onClose={onClose}>
      <Form
        form={form}
        onSubmit={async ({ moveTo }) => {
          await api.post(`/deals/stages/${stage.id}/archive`, { moveTo: Number(moveTo) });
          toast.success(t("common.saved"));
          refreshAll();
          onClose();
        }}
      >
        {/* Same kind only, so no deal becomes won or lost by accident. */}
        <SelectField name="moveTo" label={t("pipeline.moveTo")} required options={others.filter((s) => s.kind === stage.kind).map((s) => ({ value: String(s.id), label: s.name }))} />
        <SubmitButton busy={form.formState.isSubmitting}>{t("pipeline.archiveButton")}</SubmitButton>
      </Form>
    </FormDialog>
  );
}

function LostReasons() {
  const { t } = useTranslation();
  const load = useLoad<{ id: number; label: string }[]>("/deals/lost-reasons");
  return (
    <Section title={t("pipeline.lostReasons")}>
      <DataState load={load}>{(reasons) => <ReasonList key={reasons.map((r) => r.id).join()} saved={reasons} />}</DataState>
    </Section>
  );
}

function ReasonList({ saved }: { saved: { id?: number; label: string }[] }) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const [reasons, setReasons] = useState(saved);
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => api.put("/deals/lost-reasons", { reasons: reasons.filter((r) => r.label.trim()) }));
      }}
    >
      {reasons.map((reason, i) => (
        <div key={reason.id ?? `new-${i}`} className="flex gap-2">
          <Input
            aria-label={t("pipeline.reason", { number: i + 1 })}
            value={reason.label}
            maxLength={100}
            onChange={(e) => setReasons(reasons.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))}
          />
          <Button type="button" variant="ghost" size="icon" disabled={reasons.length === 1} aria-label={t("common.deleteNamed", { name: reason.label })} onClick={() => setReasons(reasons.filter((_, j) => j !== i))}>
            <Trash2 />
          </Button>
        </div>
      ))}
      <div className="mt-2 flex gap-2">
        <Button type="submit" disabled={busy || !reasons.some((r) => r.label.trim())}>{t("common.save")}</Button>
        <Button type="button" variant="outline" disabled={reasons.length >= 30} onClick={() => setReasons([...reasons, { label: "" }])}>
          <Plus />
          {t("common.add")}
        </Button>
      </div>
    </form>
  );
}
