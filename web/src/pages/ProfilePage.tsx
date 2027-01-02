import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { CheckField, Form, NewPasswordField, SelectField, SubmitButton, TextField } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { Facts, PageHeader, Section } from "@/components/Page";
import { Button } from "@/components/ui/button";
import { useAuth, useUser } from "@/hooks/useAuth";
import { useAction } from "@/hooks/useData";
import { api } from "@/lib/api";
import type { User } from "@/lib/types";

type Answer = { user: User };

export default function ProfilePage() {
  const { t } = useTranslation();
  const user = useUser();
  return (
    <div className="grid gap-6">
      <PageHeader title={t("nav.profile")} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section title={t("profile.about")}>
          <div className="grid gap-5">
            <Facts items={[[t("common.email"), user.email], [t("profile.role"), t(`role.${user.role}`)], [t("profile.team"), user.teamName]]} />
            <About />
          </div>
        </Section>
        <div className="grid gap-6">
          <Section title={t("auth.twoStep")}><TwoStep /></Section>
          <Section title={t("auth.password")}><ChangePassword /></Section>
          <Section title={t("profile.sessions")}><Sessions /></Section>
        </div>
      </div>
    </div>
  );
}

function About() {
  const { t } = useTranslation();
  const user = useUser();
  const { setUser } = useAuth();
  const form = useForm({
    defaultValues: { firstName: user.firstName, lastName: user.lastName, language: user.language ?? "", morningEmail: user.morningEmail },
  });
  return (
    <Form
      form={form}
      onSubmit={async (values) => {
        const res = await api.put<Answer>("/auth/me", { ...values, language: values.language || null });
        setUser(res.user);
        toast.success(t("common.saved"));
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="firstName" label={t("common.firstName")} autoComplete="given-name" required />
        <TextField name="lastName" label={t("common.lastName")} autoComplete="family-name" required />
      </div>
      <SelectField
        name="language"
        label={t("profile.language")}
        emptyLabel={t("profile.workspaceLanguage")}
        options={[
          { value: "fr", label: "Français" },
          { value: "en", label: "English" },
        ]}
      />
      <CheckField name="morningEmail" label={t("profile.morningEmail")} hint={t("profile.morningEmailHint")} />
      <SubmitButton busy={form.formState.isSubmitting} />
    </Form>
  );
}

function ChangePassword() {
  const { t } = useTranslation();
  const { setUser } = useAuth();
  const form = useForm({ defaultValues: { currentPassword: "", newPassword: "" } });
  return (
    <Form
      form={form}
      onSubmit={async (values) => {
        const res = await api.put<Answer>("/auth/me/password", values);
        setUser(res.user);
        form.reset();
        toast.success(t("auth.passwordChanged"));
      }}
    >
      <TextField name="currentPassword" label={t("profile.currentPassword")} type="password" autoComplete="current-password" required />
      <NewPasswordField name="newPassword" label={t("auth.newPassword")} />
      <SubmitButton busy={form.formState.isSubmitting} />
    </Form>
  );
}

function Sessions() {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  return (
    <div className="grid justify-items-start gap-3 text-sm">
      <p>{t("profile.sessionsDetail")}</p>
      <Button variant="outline" disabled={busy} onClick={() => void run(() => api.post("/auth/me/end-sessions"), t("profile.sessionsEnded"))}>
        {t("profile.endSessions")}
      </Button>
    </div>
  );
}

function TwoStep() {
  const { t } = useTranslation();
  const user = useUser();
  const { setUser } = useAuth();
  const [asking, setAsking] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const form = useForm({ defaultValues: { password: "" } });
  const on = user.twoFactorEnabled;

  function close() {
    setAsking(false);
    setSetup(null);
    setCodes(null);
    form.reset();
  }
  return (
    <div className="grid justify-items-start gap-3 text-sm">
      <p>{on ? t("twoStep.on") : t("twoStep.off")}</p>
      <Button variant={on ? "outline" : "default"} onClick={() => setAsking(true)}>
        {on ? t("twoStep.turnOff") : t("twoStep.turnOn")}
      </Button>
      {asking && (
        <FormDialog title={on && !codes ? t("twoStep.turnOff") : t("twoStep.turnOn")} onClose={close}>
          {codes ? (
            <div className="grid gap-4">
              <p>{t("twoStep.recovery")}</p>
              <ul className="bg-accent grid grid-cols-2 gap-2 rounded-2xl p-4 font-mono">
                {codes.map((code) => <li key={code}>{code}</li>)}
              </ul>
              <Button onClick={close}>{t("twoStep.saved")}</Button>
            </div>
          ) : setup ? (
            <ScanStep
              setup={setup}
              onDone={(recoveryCodes) => {
                setCodes(recoveryCodes);
                setUser({ ...user, twoFactorEnabled: true });
              }}
            />
          ) : (
            <Form
              form={form}
              onSubmit={async (values) => {
                if (on) {
                  await api.post("/auth/me/two-factor/disable", values);
                  setUser({ ...user, twoFactorEnabled: false });
                  close();
                } else setSetup(await api.post("/auth/me/two-factor", values));
              }}
            >
              <TextField name="password" label={t("profile.currentPassword")} type="password" autoComplete="current-password" autoFocus required />
              <SubmitButton busy={form.formState.isSubmitting}>{t("common.continue")}</SubmitButton>
            </Form>
          )}
        </FormDialog>
      )}
    </div>
  );
}

function ScanStep({ setup, onDone }: { setup: { secret: string; uri: string }; onDone: (codes: string[]) => void }) {
  const { t } = useTranslation();
  const [image, setImage] = useState<string>();
  const form = useForm({ defaultValues: { code: "" } });
  useEffect(() => {
    void QRCode.toDataURL(setup.uri, { margin: 2, width: 200 }).then(setImage);
  }, [setup.uri]);
  return (
    <Form
      form={form}
      onSubmit={async ({ code }) => onDone((await api.post<{ recoveryCodes: string[] }>("/auth/me/two-factor/confirm", { code: code.replace(/\s/g, "") })).recoveryCodes)}
    >
      <p>{t("twoStep.scan")}</p>
      {image && <img src={image} alt={t("twoStep.qr")} width={200} height={200} className="mx-auto rounded-2xl" />}
      <p className="text-muted-foreground text-xs break-all">
        {t("twoStep.manual")} <code className="text-foreground">{setup.secret}</code>
      </p>
      <TextField name="code" label={t("auth.code")} inputMode="numeric" autoComplete="one-time-code" autoFocus required />
      <SubmitButton busy={form.formState.isSubmitting}>{t("common.confirm")}</SubmitButton>
    </Form>
  );
}
