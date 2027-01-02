import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Form, SelectField, SubmitButton, TextField } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { refreshAll } from "@/hooks/useData";
import { api } from "@/lib/api";
import { toDay } from "@/lib/format";
import type { Channel } from "@/lib/types";

/**
 * Records that someone agreed, or objected, to being contacted one way.
 * Anyone who hears an objection can record it. Consent is for those who may edit the contact.
 */
export function PermissionDialog({
  contactId,
  channel,
  canConsent,
  onClose,
}: {
  contactId: number;
  channel: Channel;
  canConsent: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const form = useForm({
    defaultValues: { status: "objected", source: "", wording: "", decidedOn: toDay(new Date()), expiresOn: "" },
  });
  const consented = form.watch("status") === "consented";
  return (
    <FormDialog title={t(`permission.title_${channel}`)} onClose={onClose}>
      <Form
        form={form}
        onSubmit={async ({ wording, expiresOn, ...values }) => {
          await api.post(`/contacts/${contactId}/permissions`, {
            channel,
            ...values,
            ...(consented ? { wording, expiresOn: expiresOn || null } : {}),
          });
          refreshAll();
          onClose();
        }}
      >
        <SelectField
          name="status"
          label={t("permission.decision")}
          options={[
            { value: "objected", label: t("permission.objected") },
            ...(canConsent ? [{ value: "consented", label: t("permission.consented") }] : []),
          ]}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="decidedOn" label={t("permission.decidedOn")} type="date" max={toDay(new Date())} required />
          {consented && (
            <TextField
              name="expiresOn"
              label={t("permission.expiresOn")}
              type="date"
              hint={channel === "phone" ? t("permission.expiresHint") : undefined}
            />
          )}
        </div>
        <TextField name="source" label={t("permission.source")} placeholder={t("permission.sourceExample")} maxLength={255} />
        {consented && <TextField name="wording" label={t("permission.wording")} hint={t("permission.wordingHint")} multiline />}
        <SubmitButton busy={form.formState.isSubmitting} />
      </Form>
    </FormDialog>
  );
}
