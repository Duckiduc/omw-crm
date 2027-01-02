import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Form, CheckField, PickerField, SelectField, SubmitButton, TextField } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { useOptions } from "@/components/records/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useUser } from "@/hooks/useAuth";
import { useDebounced, useLoad } from "@/hooks/useData";
import type { CompanyMatch, Option, Organization } from "@/lib/types";
import type { FormProps } from "./EditorProvider";
import { useSave } from "./useSave";

const TEXTS = [
  "name", "legalName", "siren", "siret", "vatNumber", "activityCode", "industry", "website", "phone", "email",
  "address", "postalCode", "city", "deliveryAddress", "deliveryPostalCode", "deliveryCity", "notes",
] as const;

export function OrganizationForm({ record, onClose }: FormProps<"organization">) {
  const { t } = useTranslation();
  const user = useUser();
  const navigate = useNavigate();
  const { organizationTypes, countries } = useOptions();
  const { save, warning } = useSave("/organizations", onClose);
  const [more, setMore] = useState(!!record);
  const [delivery, setDelivery] = useState(!!record?.deliveryAddress || !!record?.deliveryCity);
  const form = useForm({
    defaultValues: {
      ...(Object.fromEntries(TEXTS.map((key) => [key, record?.[key] ?? ""])) as Record<(typeof TEXTS)[number], string>),
      type: record?.type ?? "prospect",
      country: record?.country ?? "FR",
      deliveryCountry: record?.deliveryCountry ?? "FR",
      isPrivate: record?.isPrivate ?? false,
      owner: (record ? { id: record.ownerId, name: record.ownerName ?? "" } : { id: user.id, name: `${user.firstName} ${user.lastName}` }) as Option | null,
    },
  });
  const canAssign = !!record || user.role === "admin" || user.role === "manager";

  return (
    <FormDialog title={record ? t("organization.edit") : t("organization.add")} onClose={onClose}>
      <Form
        form={form}
        onSubmit={async ({ owner, ...values }) => {
          const website = values.website.trim();
          const saved = await save<Organization>(record?.id, {
            ...values,
            website: website && !/^https?:\/\//i.test(website) ? `https://${website}` : website,
            deliveryCountry: values.deliveryAddress || values.deliveryCity ? values.deliveryCountry : null,
            ...(canAssign && owner && owner.id !== record?.ownerId ? { ownerId: owner.id } : {}),
          });
          if (saved && !record) navigate(`/organizations/${saved.id}`);
        }}
      >
        <div>
          <TextField name="name" label={t("organization.nameOrSiren")} required autoFocus={!record} autoComplete="off" maxLength={255} />
          {user.workspace.companyLookup && (
            <CompanyLookup
              text={form.watch("name")}
              active={form.formState.dirtyFields.name === true}
              onPick={(company) => {
                form.reset(
                  {
                    ...form.getValues(),
                    name: company.name,
                    legalName: company.legalName,
                    siren: company.siren,
                    siret: company.siret ?? "",
                    vatNumber: company.vatNumber,
                    activityCode: company.activityCode ?? "",
                    address: company.address ?? "",
                    postalCode: company.postalCode ?? "",
                    city: company.city ?? "",
                    country: "FR",
                  },
                  // Nothing was typed since, so the list closes.
                  { keepDefaultValues: false },
                );
                setMore(true);
              }}
            />
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField name="type" label={t("organization.type")} options={organizationTypes} />
          {canAssign && <PickerField name="owner" label={t("common.owner")} kind="member" required />}
          <TextField name="phone" label={t("common.phone")} type="tel" maxLength={50} />
          <TextField name="email" label={t("common.email")} type="email" maxLength={255} />
        </div>
        {!more && (
          <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setMore(true)}>
            {t("form.more")}
          </Button>
        )}
        {more && (
          <>
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-3 font-medium">{t("organization.legal")}</legend>
              <TextField name="legalName" label={t("organization.legalName")} className="sm:col-span-2" maxLength={255} />
              <TextField name="siren" label="SIREN" inputMode="numeric" maxLength={11} />
              <TextField name="siret" label="SIRET" inputMode="numeric" maxLength={18} />
              <TextField name="vatNumber" label={t("organization.vatNumber")} maxLength={20} />
              <TextField name="activityCode" label={t("organization.activityCode")} maxLength={10} />
            </fieldset>
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-3 font-medium">{t("organization.billingAddress")}</legend>
              <TextField name="address" label={t("organization.address")} multiline className="sm:col-span-2" />
              <TextField name="postalCode" label={t("organization.postalCode")} maxLength={20} />
              <TextField name="city" label={t("organization.city")} maxLength={100} />
              <SelectField name="country" label={t("organization.country")} options={countries} emptyLabel="–" />
            </fieldset>
            {delivery ? (
              <fieldset className="grid gap-4 sm:grid-cols-2">
                <legend className="mb-3 font-medium">{t("organization.deliveryAddress")}</legend>
                <TextField name="deliveryAddress" label={t("organization.address")} multiline className="sm:col-span-2" />
                <TextField name="deliveryPostalCode" label={t("organization.postalCode")} maxLength={20} />
                <TextField name="deliveryCity" label={t("organization.city")} maxLength={100} />
                <SelectField name="deliveryCountry" label={t("organization.country")} options={countries} emptyLabel="–" />
              </fieldset>
            ) : (
              <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setDelivery(true)}>
                {t("organization.addDelivery")}
              </Button>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField name="website" label={t("organization.website")} type="url" maxLength={255} />
              <TextField name="industry" label={t("organization.industry")} maxLength={100} />
            </div>
            <TextField name="notes" label={t("common.notes")} multiline />
            <CheckField name="isPrivate" label={t("common.private")} hint={t("common.privateHint")} />
          </>
        )}
        {warning}
        <SubmitButton busy={form.formState.isSubmitting} />
      </Form>
    </FormDialog>
  );
}

/** Suggestions from the public company register. The form works just as well without them. */
function CompanyLookup({
  text,
  active,
  onPick,
}: {
  text: string;
  active: boolean;
  onPick: (company: CompanyMatch) => void;
}) {
  const { t } = useTranslation();
  const q = useDebounced(text.trim(), 400);
  const { data, loading } = useLoad<{ available: boolean; companies: CompanyMatch[] }>(
    active && q.length >= 3 ? "/organizations/lookup" : null,
    { q },
  );
  if (!active || q.length < 3) return null;
  return (
    <div className="bg-accent mt-2 rounded-2xl p-2 text-sm">
      <p role="status" className="text-muted-foreground px-2 py-1 text-xs">
        {!data && loading
          ? t("lookup.searching")
          : !data?.available
            ? t("lookup.unavailable")
            : data.companies.length === 0
              ? t("lookup.nothing")
              : t("lookup.choose")}
      </p>
      <ul>
        {data?.companies.map((company) => (
          <li key={company.siren}>
            <button
              type="button"
              onClick={() => onPick(company)}
              className="hover:bg-popover focus-visible:ring-ring/50 w-full rounded-xl px-2 py-1.5 text-left outline-none focus-visible:ring-3"
            >
              <span className="font-medium">{company.name}</span>{" "}
              {company.closed && <Badge variant="destructive">{t("lookup.closed")}</Badge>}
              <span className="text-muted-foreground block text-xs">
                {[company.siren, company.postalCode, company.city].filter(Boolean).join(" · ")}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
