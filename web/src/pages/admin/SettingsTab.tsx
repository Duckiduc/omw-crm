import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { CheckField, Form, SelectField, SubmitButton, TextField } from "@/components/fields";
import { DataState, Section } from "@/components/Page";
import { CURRENCIES } from "@/components/editor/DealForm";
import { useAuth } from "@/hooks/useAuth";
import { useLoad } from "@/hooks/useData";
import { api } from "@/lib/api";
import type { Language, User } from "@/lib/types";

interface Settings {
  name: string;
  language: Language;
  currency: string;
  timezone: string;
  personalMode: boolean;
  companyLookup: boolean;
  versionCheck: boolean;
  contactAgainDays: number;
  personalContacts: number;
}

export function SettingsTab() {
  const { t } = useTranslation();
  const load = useLoad<Settings>("/admin/workspace");
  return (
    <Section title={t("admin.workspace")} className="max-w-3xl">
      <DataState load={load}>{(settings) => <Fields settings={settings} />}</DataState>
    </Section>
  );
}

function Fields({ settings }: { settings: Settings }) {
  const { t } = useTranslation();
  const { setUser } = useAuth();
  const { personalContacts, ...values } = settings;
  const form = useForm({ defaultValues: { ...values, contactAgainDays: String(values.contactAgainDays) } });
  const zones = [...new Set([settings.timezone, ...Intl.supportedValuesOf("timeZone")])];
  return (
    <Form
      form={form}
      onSubmit={async (next) => {
        await api.put("/admin/workspace", { ...next, contactAgainDays: Number(next.contactAgainDays) });
        setUser((await api.get<{ user: User }>("/auth/me")).user);
        toast.success(t("common.saved"));
      }}
    >
      <TextField name="name" label={t("setup.workspaceName")} required maxLength={255} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField name="language" label={t("profile.language")} options={[{ value: "fr", label: "Français" }, { value: "en", label: "English" }]} hint={t("settings.languageHint")} />
        <SelectField name="currency" label={t("deal.currency")} options={[...new Set([settings.currency, ...CURRENCIES])].map((value) => ({ value, label: value }))} hint={t("settings.currencyHint")} />
        <SelectField name="timezone" label={t("settings.timezone")} options={zones.map((value) => ({ value, label: value.replaceAll("_", " ") }))} />
        <TextField name="contactAgainDays" label={t("settings.contactAgainDays")} type="number" min={1} max={3650} required hint={t("settings.contactAgainHint")} />
      </div>
      <CheckField name="companyLookup" label={t("settings.companyLookup")} hint={t("settings.companyLookupHint")} />
      <CheckField name="versionCheck" label={t("settings.versionCheck")} hint={t("settings.versionCheckHint")} />
      <CheckField
        name="personalMode"
        label={t("settings.personalMode")}
        hint={personalContacts > 0 ? t("settings.personalModeCount", { count: personalContacts }) : t("settings.personalModeHint")}
      />
      <SubmitButton busy={form.formState.isSubmitting} />
    </Form>
  );
}
