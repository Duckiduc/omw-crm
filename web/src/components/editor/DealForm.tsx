import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { CheckField, Form, PickerField, SelectField, SubmitButton, TextField } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { DataState } from "@/components/Page";
import { useUser } from "@/hooks/useAuth";
import { useLoad } from "@/hooks/useData";
import { parseAmount } from "@/lib/format";
import type { Deal, Option, Stage } from "@/lib/types";
import type { FormProps } from "./EditorProvider";
import { useSave } from "./useSave";

export const CURRENCIES = ["EUR", "USD", "GBP", "CHF", "CAD", "MAD", "TND", "DZD", "XOF", "XAF", "XPF", "PLN", "SEK", "DKK", "NOK", "JPY", "CNY", "AUD"];

export function DealForm(props: FormProps<"deal">) {
  const { t } = useTranslation();
  const stages = useLoad<Stage[]>("/deals/stages");
  const reasons = useLoad<{ id: number; label: string }[]>("/deals/lost-reasons");
  return (
    <FormDialog title={props.record ? t("deal.edit") : t("deal.add")} onClose={props.onClose}>
      <DataState load={stages}>{(data) => <Fields {...props} stages={data} reasons={reasons.data ?? []} />}</DataState>
    </FormDialog>
  );
}

function Fields({
  record,
  defaults,
  onClose,
  stages,
  reasons,
}: FormProps<"deal"> & { stages: Stage[]; reasons: { id: number; label: string }[] }) {
  const { t } = useTranslation();
  const user = useUser();
  const navigate = useNavigate();
  const { save, warning } = useSave("/deals", onClose);
  const canAssign = !!record || user.role === "admin" || user.role === "manager";
  const option = (id: number | null | undefined, name: string | null | undefined): Option | null =>
    id ? { id, name: name ?? "" } : null;
  const form = useForm({
    defaultValues: {
      title: record?.title ?? "",
      value: record ? String(Number(record.value)).replace(".", ",") : "",
      currency: record?.currency ?? user.workspace.currency,
      stageId: String(record?.stage_id ?? stages.find((stage) => stage.kind === "open")?.id ?? ""),
      lostReasonId: record?.lost_reason_id ? String(record.lost_reason_id) : "",
      organization: option(record?.organization_id, record?.organization_name) ?? defaults.organization ?? null,
      contact: option(record?.contact_id, record?.contact_name) ?? defaults.contact ?? null,
      expectedCloseDate: record?.expected_close_date?.slice(0, 10) ?? "",
      probability: record?.probability == null ? "" : String(record.probability),
      notes: record?.notes ?? "",
      isPrivate: record?.is_private ?? false,
      owner: option(record?.owner_id, record?.owner_name) ?? { id: user.id, name: `${user.firstName} ${user.lastName}` },
    },
  });
  const stage = stages.find((s) => String(s.id) === form.watch("stageId"));

  return (
    <Form
      form={form}
      onSubmit={async ({ organization, contact, owner, value, probability, lostReasonId, stageId, ...values }) => {
        const amount = parseAmount(value);
        if (amount === null) return form.setError("value", { message: t("form.invalidAmount") }, { shouldFocus: true });
        const saved = await save<Deal>(record?.id, {
          ...values,
          value: amount,
          stageId: Number(stageId),
          probability: probability === "" ? null : Math.min(100, Math.max(0, Math.round(Number(probability)))),
          organizationId: organization?.id ?? null,
          contactId: contact?.id ?? null,
          ...(stage?.kind === "lost" && lostReasonId ? { lostReasonId: Number(lostReasonId) } : {}),
          ...(canAssign && owner && owner.id !== record?.owner_id ? { ownerId: owner.id } : {}),
        });
        if (saved && !record && !defaults.organization && !defaults.contact) navigate(`/deals/${saved.id}`);
      }}
    >
      <TextField name="title" label={t("deal.title")} required autoFocus={!record} maxLength={255} />
      <div className="grid gap-4 sm:grid-cols-2">
        <PickerField name="organization" label={t("common.organization")} kind="organization" creatable />
        <PickerField name="contact" label={t("common.contact")} kind="contact" query={{ category: "professional" }} />
        <div className="grid grid-cols-[1fr_6.5rem] gap-2">
          <TextField name="value" label={t("deal.amount")} inputMode="decimal" autoComplete="off" />
          <SelectField
            name="currency"
            label={t("deal.currency")}
            options={[...new Set([form.getValues("currency"), ...CURRENCIES])].map((value) => ({ value, label: value }))}
          />
        </div>
        <TextField name="expectedCloseDate" label={t("deal.expectedClose")} type="date" />
        <SelectField
          name="stageId"
          label={t("deal.stage")}
          options={stages.map((s) => ({ value: String(s.id), label: s.name }))}
        />
        {stage?.kind === "open" && (
          <TextField
            name="probability"
            label={t("deal.probability")}
            type="number"
            min={0}
            max={100}
            placeholder={String(stage.default_probability)}
            hint={t("deal.probabilityHint", { value: stage.default_probability })}
          />
        )}
        {stage?.kind === "lost" && (
          <SelectField
            name="lostReasonId"
            label={t("deal.lostReason")}
            required
            options={reasons.map((r) => ({ value: String(r.id), label: r.label }))}
          />
        )}
        {canAssign && <PickerField name="owner" label={t("common.owner")} kind="member" required />}
      </div>
      <TextField name="notes" label={t("common.notes")} multiline />
      <CheckField name="isPrivate" label={t("common.private")} hint={t("common.privateHint")} />
      {warning}
      <SubmitButton busy={form.formState.isSubmitting} />
    </Form>
  );
}
