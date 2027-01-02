import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { Form, NewPasswordField, SubmitButton, TextField } from "@/components/fields";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api";
import i18n from "@/lib/i18n";
import type { User } from "@/lib/types";
import { AuthCard } from "./AuthCard";

/** The first visit: creates the company's workspace and its first administrator. */
export default function SetupPage() {
  const { t } = useTranslation();
  const { setup, setUser } = useAuth();
  const [params] = useSearchParams();
  const form = useForm({
    defaultValues: {
      code: params.get("code") ?? "",
      workspaceName: "",
      firstName: "",
      lastName: "",
      email: "",
      password: "",
    },
  });
  return (
    <AuthCard title={t("setup.title")} intro={t("setup.intro")}>
      <Form
        form={form}
        onSubmit={async (values) => {
          const { user } = await api.post<{ user: User }>("/setup", { ...values, language: i18n.language });
          setUser(user);
        }}
      >
        {setup?.codeRequired && (
          <TextField name="code" label={t("setup.code")} hint={t("setup.codeHint")} autoComplete="off" required />
        )}
        <TextField name="workspaceName" label={t("setup.workspaceName")} autoComplete="organization" autoFocus required />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="firstName" label={t("common.firstName")} autoComplete="given-name" required />
          <TextField name="lastName" label={t("common.lastName")} autoComplete="family-name" required />
        </div>
        <TextField name="email" label={t("common.email")} type="email" autoComplete="username" required />
        <NewPasswordField name="password" label={t("auth.password")} />
        <SubmitButton busy={form.formState.isSubmitting}>{t("setup.start")}</SubmitButton>
      </Form>
    </AuthCard>
  );
}
