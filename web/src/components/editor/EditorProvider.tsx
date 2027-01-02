import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Form, SelectField, SubmitButton } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { EditorContext, type Defaults, type Editor, type RecordKind, type Records } from "@/contexts/EditorContext";
import { useAction, useLoad } from "@/hooks/useData";
import { api } from "@/lib/api";
import type { Activity, Deal, Stage } from "@/lib/types";
import { ActivityForm } from "./ActivityForm";
import { CompleteDialog } from "./CompleteDialog";
import { ContactForm } from "./ContactForm";
import { DealForm } from "./DealForm";
import { OrganizationForm } from "./OrganizationForm";

type Open = {
  [K in RecordKind]: { kind: K; record?: Records[K]; defaults: Defaults };
}[RecordKind];

export interface FormProps<K extends RecordKind> {
  record?: Records[K];
  defaults: Defaults;
  onClose: () => void;
}

export function EditorProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { run } = useAction();
  const [open, setOpen] = useState<Open | null>(null);
  const [completing, setCompleting] = useState<Activity | null>(null);
  const [losing, setLosing] = useState<{ deal: Deal; stage: Stage; done: (moved: boolean) => void } | null>(null);
  const close = () => setOpen(null);

  const editor: Editor = {
    edit: (kind, options) => setOpen({ kind, record: options?.record, defaults: options?.defaults ?? {} } as Open),
    complete: (activity) => {
      if (!activity.completed) setCompleting(activity);
      else void run(() => api.patch(`/activities/${activity.id}/complete`, { completed: false }), t("activity.reopened"));
    },
    moveDeal: async (deal, stage) => {
      if (stage.kind === "lost") return new Promise((done) => setLosing({ deal, stage, done }));
      const moved = await run(() => api.put(`/deals/${deal.id}`, { stageId: stage.id }), t("deal.moved", { stage: stage.name }));
      return moved !== undefined;
    },
  };

  function endLosing(moved: boolean) {
    losing?.done(moved);
    setLosing(null);
  }

  return (
    <EditorContext.Provider value={editor}>
      {children}
      {open?.kind === "organization" && <OrganizationForm {...open} onClose={close} />}
      {open?.kind === "contact" && <ContactForm {...open} onClose={close} />}
      {open?.kind === "deal" && <DealForm {...open} onClose={close} />}
      {open?.kind === "activity" && <ActivityForm {...open} onClose={close} />}
      {completing && <CompleteDialog activity={completing} onClose={() => setCompleting(null)} />}
      {losing && <LostDialog deal={losing.deal} stage={losing.stage} onClose={endLosing} />}
    </EditorContext.Provider>
  );
}

function LostDialog({ deal, stage, onClose }: { deal: Deal; stage: Stage; onClose: (moved: boolean) => void }) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const reasons = useLoad<{ id: number; label: string }[]>("/deals/lost-reasons");
  const form = useForm({ defaultValues: { reason: "" } });
  return (
    <FormDialog title={t("deal.lostTitle", { deal: deal.title })} onClose={() => onClose(false)}>
      <Form
        form={form}
        onSubmit={async ({ reason }) => {
          const saved = await run(
            () => api.put(`/deals/${deal.id}`, { stageId: stage.id, lostReasonId: Number(reason) }),
            t("deal.moved", { stage: stage.name }),
          );
          if (saved) onClose(true);
        }}
      >
        <SelectField
          name="reason"
          label={t("deal.lostReason")}
          required
          options={(reasons.data ?? []).map((r) => ({ value: String(r.id), label: r.label }))}
        />
        <SubmitButton busy={busy} />
      </Form>
    </FormDialog>
  );
}
