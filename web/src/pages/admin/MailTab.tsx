import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Form, SelectField, SubmitButton, TextField } from "@/components/fields";
import { DataState, Section } from "@/components/Page";
import { Button } from "@/components/ui/button";
import { useUser } from "@/hooks/useAuth";
import { useConfirm } from "@/hooks/useConfirm";
import { errorText, refreshAll, useAction, useLoad } from "@/hooks/useData";
import { api, ApiError } from "@/lib/api";

interface Mail {
  host: string;
  port: number;
  security: "tls" | "starttls" | "none";
  user?: string;
  from: string;
  appUrl: string;
  hasPassword: boolean;
}

export function MailTab() {
  const { t } = useTranslation();
  const load = useLoad<{ settings: Mail | null }>("/admin/mail");
  return (
    <Section title={t("admin.mail")} className="max-w-3xl">
      <p className="text-muted-foreground mb-5 max-w-prose text-sm">{t("mail.detail")}</p>
      <DataState load={load}>{({ settings }) => <Fields key={settings ? "set" : "unset"} settings={settings} />}</DataState>
    </Section>
  );
}

function Fields({ settings }: { settings: Mail | null }) {
  const { t } = useTranslation();
  const user = useUser();
  const confirm = useConfirm();
  const { run, busy } = useAction();
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const form = useForm({
    defaultValues: {
      host: settings?.host ?? "",
      port: String(settings?.port ?? 587),
      security: settings?.security ?? "starttls",
      user: settings?.user ?? "",
      password: "",
      from: settings?.from ?? "",
      appUrl: settings?.appUrl ?? window.location.origin,
    },
  });

  async function sendTest() {
    setTesting(true);
    setTest(null);
    try {
      await api.post("/admin/mail/test");
      setTest({ ok: true, text: t("mail.testSent", { email: user.email }) });
    } catch (error) {
      const reason = error instanceof ApiError ? error.details.reason : null;
      setTest({ ok: false, text: [errorText(error), reason].filter(Boolean).join(" ") });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Form
      form={form}
      onSubmit={async ({ password, ...values }) => {
        await api.put("/admin/mail", { ...values, port: Number(values.port), ...(password ? { password } : {}) });
        form.setValue("password", "");
        toast.success(t("common.saved"));
        refreshAll();
        await sendTest();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <TextField name="host" label={t("mail.host")} placeholder="smtp.example.com" autoComplete="off" required />
        <TextField name="port" label={t("mail.port")} type="number" min={1} max={65535} required />
      </div>
      <SelectField
        name="security"
        label={t("mail.security")}
        options={[
          { value: "starttls", label: t("mail.starttls") },
          { value: "tls", label: t("mail.tls") },
          { value: "none", label: t("mail.none") },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="user" label={t("mail.user")} autoComplete="off" />
        <TextField name="password" label={t("auth.password")} type="password" autoComplete="new-password" hint={settings?.hasPassword ? t("mail.keepPassword") : undefined} />
        <TextField name="from" label={t("mail.from")} type="email" required />
        <TextField name="appUrl" label={t("mail.appUrl")} type="url" hint={t("mail.appUrlHint")} required />
      </div>
      {test && (
        <p role="status" className={test.ok ? "text-sm" : "text-alert-text text-sm break-words"}>
          {test.text}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <SubmitButton busy={form.formState.isSubmitting || testing}>{t("mail.saveAndTest")}</SubmitButton>
        {settings && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={async () => {
              if (await confirm({ title: t("mail.removeTitle"), description: t("mail.removeDetail"), confirmLabel: t("mail.remove") })) {
                await run(() => api.delete("/admin/mail"), t("common.deleted"));
              }
            }}
          >
            {t("mail.remove")}
          </Button>
        )}
      </div>
    </Form>
  );
}
