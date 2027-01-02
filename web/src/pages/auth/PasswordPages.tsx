import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Form, NewPasswordField, SubmitButton, TextField } from "@/components/fields";
import { DataState } from "@/components/Page";
import { useAuth } from "@/hooks/useAuth";
import { useLoad } from "@/hooks/useData";
import { api } from "@/lib/api";
import i18n from "@/lib/i18n";
import type { Language, User } from "@/lib/types";
import { AuthCard } from "./AuthCard";

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [answer, setAnswer] = useState<{ emailAvailable: boolean } | null>(null);
  const form = useForm({ defaultValues: { email: "" } });
  if (answer) {
    return (
      <AuthCard title={t("auth.forgotTitle")} back>
        <p role="status">{answer.emailAvailable ? t("auth.resetSent") : t("auth.resetAskAdmin")}</p>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t("auth.forgotTitle")} intro={t("auth.forgotIntro")} back>
      <Form form={form} onSubmit={async (values) => setAnswer(await api.post("/auth/forgot-password", values))}>
        <TextField name="email" label={t("common.email")} type="email" autoComplete="username" autoFocus required />
        <SubmitButton busy={form.formState.isSubmitting}>{t("auth.sendLink")}</SubmitButton>
      </Form>
    </AuthCard>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const { token } = useParams();
  const navigate = useNavigate();
  const form = useForm({ defaultValues: { password: "" } });
  return (
    <AuthCard title={t("auth.newPasswordTitle")} back>
      <Form
        form={form}
        onSubmit={async ({ password }) => {
          await api.post("/auth/reset-password", { token, password });
          toast.success(t("auth.passwordChanged"));
          navigate("/login");
        }}
      >
        <NewPasswordField name="password" label={t("auth.newPassword")} />
        <SubmitButton busy={form.formState.isSubmitting} />
      </Form>
    </AuthCard>
  );
}

interface Invitation {
  email: string;
  workspaceName: string;
  language: Language;
}

export function InvitationPage() {
  const { t } = useTranslation();
  const { token } = useParams();
  const load = useLoad<Invitation>(`/auth/invitations/${token}`);
  return (
    <AuthCard title={load.data ? t("auth.join", { name: load.data.workspaceName }) : t("auth.invitation")} back>
      <DataState load={load} rows={2}>
        {(invitation) => <JoinForm token={token!} invitation={invitation} />}
      </DataState>
    </AuthCard>
  );
}

function JoinForm({ token, invitation }: { token: string; invitation: Invitation }) {
  const { t } = useTranslation();
  const { setUser } = useAuth();
  const form = useForm({ defaultValues: { email: invitation.email, firstName: "", lastName: "", password: "" } });
  return (
    <Form
      form={form}
      onSubmit={async ({ email: _email, ...values }) => {
        const { user } = await api.post<{ user: User }>("/auth/accept-invitation", { token, ...values });
        // Someone who switched language on this page keeps it.
        if (i18n.language !== user.workspace.language) {
          await api.put("/auth/me", { language: i18n.language }).catch(() => {});
          user.language = i18n.language as Language;
        }
        setUser(user);
      }}
    >
      <p className="text-sm">{t("auth.joinAs", { email: invitation.email })}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="firstName" label={t("common.firstName")} autoComplete="given-name" autoFocus required />
        <TextField name="lastName" label={t("common.lastName")} autoComplete="family-name" required />
      </div>
      <NewPasswordField name="password" label={t("auth.password")} />
      <SubmitButton busy={form.formState.isSubmitting}>{t("auth.createAccount")}</SubmitButton>
    </Form>
  );
}
