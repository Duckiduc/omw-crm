import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Form, SubmitButton, TextField } from "@/components/fields";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";
import { AuthCard } from "./AuthCard";

export default function LoginPage() {
  const { t } = useTranslation();
  const { setUser } = useAuth();
  const [ticket, setTicket] = useState<string | null>(null);
  const form = useForm({ defaultValues: { email: "", password: "" } });

  if (ticket) return <CodeStep ticket={ticket} />;
  return (
    <AuthCard title={t("auth.signIn")}>
      <Form
        form={form}
        onSubmit={async (values) => {
          const res = await api.post<{ user: User } | { ticket: string }>("/auth/login", values);
          if ("ticket" in res) setTicket(res.ticket);
          else setUser(res.user);
        }}
      >
        <TextField name="email" label={t("common.email")} type="email" autoComplete="username" autoFocus required />
        <TextField name="password" label={t("auth.password")} type="password" autoComplete="current-password" required />
        <SubmitButton busy={form.formState.isSubmitting}>{t("auth.signIn")}</SubmitButton>
      </Form>
      <Link to="/forgot-password" className="justify-self-start text-sm underline underline-offset-4">
        {t("auth.forgot")}
      </Link>
    </AuthCard>
  );
}

function CodeStep({ ticket }: { ticket: string }) {
  const { t } = useTranslation();
  const { setUser } = useAuth();
  const form = useForm({ defaultValues: { code: "" } });
  return (
    <AuthCard title={t("auth.twoStep")} intro={t("auth.twoStepIntro")}>
      <Form
        form={form}
        onSubmit={async ({ code }) => {
          const { user } = await api.post<{ user: User }>("/auth/login/two-factor", { ticket, code });
          setUser(user);
        }}
      >
        <TextField name="code" label={t("auth.code")} autoComplete="one-time-code" autoFocus required />
        <SubmitButton busy={form.formState.isSubmitting}>{t("auth.signIn")}</SubmitButton>
      </Form>
    </AuthCard>
  );
}
