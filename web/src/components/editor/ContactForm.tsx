import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Form, PickerField, SelectField, SubmitButton, TagsField, TextField } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { useOptions } from "@/components/records/shared";
import { Button } from "@/components/ui/button";
import { useUser } from "@/hooks/useAuth";
import { useContactMode } from "@/hooks/useContactMode";
import type { Contact, Option } from "@/lib/types";
import type { FormProps } from "./EditorProvider";
import { useSave } from "./useSave";

const RELATIONSHIPS = ["family", "friend", "partner", "acquaintance", "other"] as const;

export function ContactForm({ record, defaults, onClose }: FormProps<"contact">) {
  const { t } = useTranslation();
  const user = useUser();
  const navigate = useNavigate();
  const { mode } = useContactMode();
  const { statuses } = useOptions();
  const { save, warning } = useSave("/contacts", onClose);
  const [more, setMore] = useState(!!record);
  const category = record?.category ?? (defaults.organization ? "professional" : mode);
  const professional = category === "professional";
  const canAssign = professional && (!!record || user.role === "admin" || user.role === "manager");
  const form = useForm({
    defaultValues: {
      firstName: record?.firstName ?? "",
      lastName: record?.lastName ?? "",
      email: record?.email ?? "",
      phone: record?.phone ?? "",
      position: record?.position ?? "",
      organization: (record?.organizationId
        ? { id: record.organizationId, name: record.organizationName ?? "" }
        : (defaults.organization ?? null)) as Option | null,
      status: record?.status ?? "warm",
      tags: record?.tags ?? [],
      notes: record?.notes ?? "",
      dataSource: record?.dataSource ?? "",
      audience: record?.audience ?? "professional",
      relationship: record?.relationship ?? "",
      birthday: record?.birthday ?? "",
      howWeMet: record?.howWeMet ?? "",
      checkInFrequencyDays: record?.checkInFrequencyDays ? String(record.checkInFrequencyDays) : "",
      owner: (record ? { id: record.ownerId, name: record.ownerName ?? "" } : { id: user.id, name: `${user.firstName} ${user.lastName}` }) as Option | null,
    },
  });

  return (
    <FormDialog title={record ? t("contact.edit") : t("contact.add")} onClose={onClose}>
      <Form
        form={form}
        onSubmit={async ({ organization, owner, relationship, birthday, howWeMet, checkInFrequencyDays, dataSource, audience, ...values }) => {
          const saved = await save<Contact>(record?.id, {
            ...values,
            ...(record ? {} : { category }),
            organizationId: organization?.id ?? null,
            ...(professional
              ? { dataSource, audience }
              : {
                  relationship: relationship || null,
                  birthday,
                  howWeMet,
                  checkInFrequencyDays: checkInFrequencyDays ? Number(checkInFrequencyDays) : null,
                }),
            ...(canAssign && owner && owner.id !== record?.ownerId ? { ownerId: owner.id } : {}),
          });
          if (saved && !record && !defaults.organization) navigate(`/contacts/${saved.id}`);
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="firstName" label={t("common.firstName")} autoFocus={!record} autoComplete="off" maxLength={100} />
          <TextField name="lastName" label={t("common.lastName")} required={professional} autoComplete="off" maxLength={100} />
          <PickerField name="organization" label={t("common.organization")} kind="organization" creatable />
          <TextField name="position" label={t("contact.position")} maxLength={100} />
          <TextField name="email" label={t("common.email")} type="email" autoComplete="off" maxLength={255} />
          <TextField name="phone" label={t("common.phone")} type="tel" autoComplete="off" maxLength={50} />
        </div>
        {!more && (
          <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setMore(true)}>
            {t("form.more")}
          </Button>
        )}
        {more && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField name="status" label={t("contact.status")} options={statuses} />
              {canAssign && <PickerField name="owner" label={t("common.owner")} kind="member" required />}
              {professional ? (
                <>
                  <TextField
                    name="dataSource"
                    label={t("contact.dataSource")}
                    hint={t("contact.dataSourceHint")}
                    suggestions={[t("source.meeting"), t("source.event"), t("source.website"), t("source.referral"), t("source.list")]}
                    maxLength={255}
                  />
                  <SelectField
                    name="audience"
                    label={t("contact.audience")}
                    hint={t("contact.audienceHint")}
                    options={[
                      { value: "professional", label: t("audience.professional") },
                      { value: "consumer", label: t("audience.consumer") },
                    ]}
                  />
                </>
              ) : (
                <>
                  <SelectField
                    name="relationship"
                    label={t("contact.relationship")}
                    emptyLabel="–"
                    options={RELATIONSHIPS.map((value) => ({ value, label: t(`relationship.${value}`) }))}
                  />
                  <TextField name="birthday" label={t("contact.birthday")} type="date" />
                  <SelectField
                    name="checkInFrequencyDays"
                    label={t("contact.checkIn")}
                    emptyLabel={t("contact.noCheckIn")}
                    options={[7, 14, 30, 90, 180, 365].map((days) => ({
                      value: String(days),
                      label: t("contact.everyDays", { count: days }),
                    }))}
                  />
                </>
              )}
            </div>
            {!professional && <TextField name="howWeMet" label={t("contact.howWeMet")} multiline />}
            <TagsField name="tags" label={t("contact.tags")} />
            <TextField name="notes" label={t("common.notes")} multiline />
          </>
        )}
        {warning}
        <SubmitButton busy={form.formState.isSubmitting} />
      </Form>
    </FormDialog>
  );
}
