import { useState } from "react";
import { Copy, Pencil, Trash2, UserPlus } from "lucide-react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Choose, Form, SelectField, SubmitButton, TextField } from "@/components/fields";
import { FormDialog } from "@/components/FormDialog";
import { DataState, EmptyState, Section } from "@/components/Page";
import { FilterPills, Pager, SearchField } from "@/components/PageControls";
import { Picker } from "@/components/Picker";
import { useOptions } from "@/components/records/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth, useUser } from "@/hooks/useAuth";
import { useConfirm } from "@/hooks/useConfirm";
import { refreshAll, useAction, useDebounced, useLoad } from "@/hooks/useData";
import { api } from "@/lib/api";
import { formatMoment } from "@/lib/format";
import type { Option, Pagination, Role, User } from "@/lib/types";
import { AddButton } from "../OrganizationPage";

interface Member {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  teamId: number | null;
  teamName: string | null;
  twoFactorEnabled: boolean;
  removedAt: string | null;
}
interface Team {
  id: number;
  name: string;
  members: number;
}

export function UsersTab() {
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Users />
      <div className="grid gap-6">
        <Invitations />
        <Teams />
      </div>
    </div>
  );
}

function Users() {
  const { t } = useTranslation();
  const { roles } = useOptions();
  const { run, busy } = useAction();
  const [text, setText] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState<"active" | "removed">("active");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Member | null>(null);
  const [inviting, setInviting] = useState(false);
  const search = useDebounced(text);
  const load = useLoad<{ users: Member[]; pagination: Pagination }>("/admin/users", { search, role, status, page });
  return (
    <Section
      title={t("admin.users")}
      count={load.data?.pagination.total}
      action={
        <Button size="sm" onClick={() => setInviting(true)}>
          <UserPlus />
          {t("users.invite")}
        </Button>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchField value={text} onChange={(value) => { setText(value); setPage(1); }} label={t("users.search")} />
        <Choose aria-label={t("profile.role")} value={role} onChange={(value) => { setRole(value); setPage(1); }} options={roles} emptyLabel={t("users.allRoles")} className="w-44" />
        <FilterPills
          label={t("users.status")}
          options={[{ value: "active", label: t("users.active") }, { value: "removed", label: t("users.removed") }]}
          value={status}
          onChange={(value) => { setStatus(value); setPage(1); }}
        />
      </div>
      <DataState load={load}>
        {({ users, pagination }) =>
          users.length === 0 ? (
            <EmptyState>{t("common.noMatch")}</EmptyState>
          ) : (
            <div className="grid gap-4">
              <ul className="grid gap-2">
                {users.map((member) => {
                  const name = `${member.firstName} ${member.lastName}`;
                  return (
                    <li key={member.id} className="bg-tile flex flex-wrap items-center gap-3 rounded-2xl p-3 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{name}</p>
                        <p className="text-muted-foreground text-xs break-all">
                          {[member.email, member.teamName, member.removedAt && t("users.removedOn", { date: formatMoment(member.removedAt) })].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <Badge variant={member.role === "admin" ? "default" : "secondary"}>{t(`role.${member.role}`)}</Badge>
                      {member.removedAt ? (
                        <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(() => api.post(`/admin/users/${member.id}/restore`), t("users.restored"))}>
                          {t("users.restore")}
                        </Button>
                      ) : (
                        <Button variant="ghost" size="icon-sm" aria-label={t("common.editNamed", { name })} onClick={() => setEditing(member)}>
                          <Pencil />
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
              <Pager page={pagination.page} totalPages={pagination.totalPages} onChange={setPage} />
            </div>
          )
        }
      </DataState>
      {inviting && <InviteDialog onClose={() => setInviting(false)} />}
      {editing && <MemberDialog member={editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function CopyLink({ path }: { path: string }) {
  const { t } = useTranslation();
  const url = window.location.origin + path;
  return (
    <div className="flex gap-2">
      <Input readOnly aria-label={t("users.link")} value={url} onFocus={(e) => e.target.select()} className="text-xs" />
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={t("users.copy")}
        title={t("users.copy")}
        onClick={() => {
          // Only available over HTTPS. Otherwise the field can still be selected and copied by hand.
          void navigator.clipboard?.writeText(url).then(() => toast.success(t("users.copied")));
        }}
      >
        <Copy />
      </Button>
    </div>
  );
}

const ROLE_WORDS: Record<string, Role> = {
  admin: "admin", administrator: "admin", administrateur: "admin", administratrice: "admin",
  manager: "manager", responsable: "manager",
  member: "member", membre: "member",
  reader: "reader", lecteur: "reader", lectrice: "reader",
};

/** One person per line: "email", or "email; role; team" as pasted from a spreadsheet. */
function parseInvitations(text: string, role: Role, team: string) {
  return text
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [email, ...rest] = line.split(/[;,\t]/).map((cell) => cell.trim());
      const own = rest.find((cell) => ROLE_WORDS[cell.toLowerCase()]);
      const ownTeam = rest.find((cell) => cell && cell !== own);
      return { email, role: own ? ROLE_WORDS[own.toLowerCase()] : role, team: ownTeam ?? (team || undefined) };
    });
}

interface Invited {
  email: string;
  path?: string;
  emailed?: boolean;
  error?: string;
}

function InviteDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { roles } = useOptions();
  const teams = useLoad<Team[]>("/members/teams");
  const [results, setResults] = useState<Invited[] | null>(null);
  const form = useForm({ defaultValues: { people: "", role: "member" as Role, team: "" } });

  if (results) {
    return (
      <FormDialog title={t("users.invited")} description={results.every((r) => r.emailed || r.error) ? t("users.invitedByEmail") : t("users.invitedByLink")} onClose={onClose}>
        <ul className="grid gap-4">
          {results.map((result) => (
            <li key={result.email} className="grid gap-1.5">
              <span className="font-medium break-all">{result.email}</span>
              {result.error ? <span className="text-alert-text">{t("errors.email_taken")}</span> : <CopyLink path={result.path!} />}
            </li>
          ))}
        </ul>
        <Button onClick={onClose}>{t("common.close")}</Button>
      </FormDialog>
    );
  }
  return (
    <FormDialog title={t("users.invite")} onClose={onClose}>
      <Form
        form={form}
        onSubmit={async ({ people, role, team }) => {
          const invitations = parseInvitations(people, role, team);
          const wrong = invitations.find(({ email }) => !/^\S+@\S+\.\S+$/.test(email));
          if (wrong) return form.setError("people", { message: t("users.wrongEmail", { email: wrong.email }) }, { shouldFocus: true });
          const res = await api.post<{ invitations: Invited[] }>("/admin/invitations", { invitations });
          setResults(res.invitations);
          refreshAll();
        }}
      >
        <TextField name="people" label={t("users.emails")} hint={t("users.emailsHint")} multiline required autoFocus />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField name="role" label={t("profile.role")} options={roles} />
          <SelectField name="team" label={t("profile.team")} options={(teams.data ?? []).map((team) => ({ value: team.name, label: team.name }))} emptyLabel={t("users.noTeam")} />
        </div>
        <RoleGuide />
        <SubmitButton busy={form.formState.isSubmitting}>{t("users.sendInvitations")}</SubmitButton>
      </Form>
    </FormDialog>
  );
}

function RoleGuide() {
  const { t } = useTranslation();
  return (
    <details className="text-muted-foreground text-xs">
      <summary className="text-foreground cursor-pointer text-sm">{t("users.roleGuide")}</summary>
      <ul className="mt-2 grid gap-1">
        {(["admin", "manager", "member", "reader"] as const).map((role) => (
          <li key={role}>
            <span className="text-foreground font-medium">{t(`role.${role}`)}</span> – {t(`roleDetail.${role}`)}
          </li>
        ))}
      </ul>
    </details>
  );
}

function MemberDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t } = useTranslation();
  const me = useUser();
  const { setUser } = useAuth();
  const { roles } = useOptions();
  const teams = useLoad<Team[]>("/members/teams");
  const { run, busy } = useAction();
  const [link, setLink] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const name = `${member.firstName} ${member.lastName}`;
  const form = useForm({
    defaultValues: {
      firstName: member.firstName,
      lastName: member.lastName,
      email: member.email,
      role: member.role,
      teamId: member.teamId ? String(member.teamId) : "",
    },
  });
  if (removing) return <RemoveDialog member={member} onClose={onClose} />;
  return (
    <FormDialog title={name} onClose={onClose}>
      <Form
        form={form}
        onSubmit={async ({ teamId, ...values }) => {
          await api.put(`/admin/users/${member.id}`, { ...values, teamId: teamId ? Number(teamId) : null });
          if (member.id === me.id) setUser((await api.get<{ user: User }>("/auth/me")).user);
          toast.success(t("common.saved"));
          refreshAll();
          onClose();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="firstName" label={t("common.firstName")} required />
          <TextField name="lastName" label={t("common.lastName")} required />
          <TextField name="email" label={t("common.email")} type="email" required className="sm:col-span-2" />
          <SelectField name="role" label={t("profile.role")} options={roles} />
          <SelectField name="teamId" label={t("profile.team")} options={(teams.data ?? []).map((team) => ({ value: String(team.id), label: team.name }))} emptyLabel={t("users.noTeam")} />
        </div>
        {form.watch("role") === "manager" && <p className="text-muted-foreground text-xs">{form.watch("teamId") ? t("users.managerOfTeam") : t("users.managerOfAll")}</p>}
        <RoleGuide />
        <SubmitButton busy={form.formState.isSubmitting} />
      </Form>
      <div className="border-border grid gap-3 border-t pt-4">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={async () => {
              const res = await run(() => api.post<{ path: string }>(`/admin/users/${member.id}/reset-link`), t("users.linkReady"));
              if (res) setLink(res.path);
            }}
          >
            {t("users.resetLink")}
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(() => api.post(`/admin/users/${member.id}/end-sessions`), t("profile.sessionsEnded"))}>
            {t("users.endSessions")}
          </Button>
          {member.twoFactorEnabled && (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(() => api.post(`/admin/users/${member.id}/disable-two-factor`), t("users.twoStepOff"))}>
              {t("twoStep.turnOff")}
            </Button>
          )}
          {member.id !== me.id && (
            <Button variant="destructive" size="sm" onClick={() => setRemoving(true)}>
              {t("users.remove")}
            </Button>
          )}
        </div>
        {link && (
          <div className="grid gap-1.5">
            <p className="text-xs">{t("users.resetLinkDetail")}</p>
            <CopyLink path={link} />
          </div>
        )}
      </div>
    </FormDialog>
  );
}

type Records = Record<"organizations" | "contacts" | "deals" | "activities" | "personal", number>;

function RemoveDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const records = useLoad<Records>(`/admin/users/${member.id}/records`);
  const [recipients, setRecipients] = useState<Option[]>([]);
  const name = `${member.firstName} ${member.lastName}`;
  return (
    <FormDialog title={t("users.removeTitle", { name })} description={t("users.removeDetail")} onClose={onClose}>
      <DataState load={records} rows={1}>
        {(counts) => (
          <div className="grid gap-2">
            <p>
              {t("users.owns")}{" "}
              {(["organizations", "contacts", "deals", "activities"] as const).map((key) => t(`users.owns_${key}`, { count: counts[key] })).join(", ")}
            </p>
            {counts.personal > 0 && <p className="text-muted-foreground">{t("users.ownsPersonal", { count: counts.personal })}</p>}
          </div>
        )}
      </DataState>
      <div className="grid gap-2">
        <span className="font-medium">{t("users.whoTakesOver")}</span>
        {recipients.map((person) => (
          <div key={person.id} className="bg-accent flex items-center justify-between rounded-2xl py-1 pr-1 pl-3">
            {person.name}
            <Button variant="ghost" size="icon-sm" aria-label={t("common.deleteNamed", { name: person.name })} onClick={() => setRecipients(recipients.filter((p) => p.id !== person.id))}>
              <Trash2 />
            </Button>
          </div>
        ))}
        <Picker
          kind="member"
          aria-label={t("users.whoTakesOver")}
          placeholder={recipients.length > 0 ? t("users.another") : t("picker.placeholder")}
          value={null}
          excludeId={member.id}
          onChange={(person) => person && !recipients.some((p) => p.id === person.id) && setRecipients([...recipients, person])}
        />
        {recipients.length > 1 && <p className="text-muted-foreground text-xs">{t("users.shared")}</p>}
      </div>
      <Button
        variant="destructive"
        disabled={busy || recipients.length === 0}
        onClick={async () => {
          if (await run(() => api.post(`/admin/users/${member.id}/remove`, { recipients: recipients.map((p) => p.id) }), t("users.removedToast", { name }))) onClose();
        }}
      >
        {t("users.removeConfirm")}
      </Button>
    </FormDialog>
  );
}

function Invitations() {
  const { t } = useTranslation();
  const { run, busy } = useAction();
  const load = useLoad<{ id: number; email: string; role: Role; teamName: string | null; expiresAt: string; expired: boolean }[]>("/admin/invitations");
  if (!load.data?.length) return null;
  return (
    <Section title={t("users.pending")} count={load.data.length}>
      <ul className="grid max-h-96 gap-2 overflow-y-auto">
        {load.data.map((invitation) => (
          <li key={invitation.id} className="bg-tile flex items-center gap-2 rounded-2xl p-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium break-all">{invitation.email}</p>
              <p className="text-muted-foreground text-xs">
                {[t(`role.${invitation.role}`), invitation.teamName, invitation.expired ? t("users.expired") : t("users.expires", { date: formatMoment(invitation.expiresAt) })].filter(Boolean).join(" · ")}
              </p>
            </div>
            <Button variant="ghost" size="icon-sm" disabled={busy} aria-label={t("users.cancelInvitation", { email: invitation.email })} onClick={() => void run(() => api.delete(`/admin/invitations/${invitation.id}`), t("common.deleted"))}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Teams() {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { run } = useAction();
  const load = useLoad<Team[]>("/members/teams");
  const [editing, setEditing] = useState<Team | "new" | null>(null);
  return (
    <Section title={t("teams.title")} action={<AddButton label={t("teams.add")} onClick={() => setEditing("new")} />}>
      <p className="text-muted-foreground mb-4 text-sm">{t("teams.detail")}</p>
      <ul className="grid gap-2">
        {load.data?.map((team) => (
          <li key={team.id} className="bg-tile flex items-center gap-1 rounded-2xl p-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{team.name}</p>
              <p className="text-muted-foreground text-xs">{t("teams.members", { count: team.members })}</p>
            </div>
            <Button variant="ghost" size="icon-sm" aria-label={t("common.editNamed", { name: team.name })} onClick={() => setEditing(team)}>
              <Pencil />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("common.deleteNamed", { name: team.name })}
              onClick={async () => {
                if (await confirm({ title: t("common.confirmDelete", { name: team.name }), description: t("teams.deleteDetail") })) {
                  await run(() => api.delete(`/admin/teams/${team.id}`), t("common.deleted"));
                }
              }}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      {editing && <TeamDialog team={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function TeamDialog({ team, onClose }: { team: Team | null; onClose: () => void }) {
  const { t } = useTranslation();
  const form = useForm({ defaultValues: { name: team?.name ?? "" } });
  return (
    <FormDialog title={team ? team.name : t("teams.add")} onClose={onClose}>
      <Form
        form={form}
        onSubmit={async (values) => {
          if (team) await api.put(`/admin/teams/${team.id}`, values);
          else await api.post("/admin/teams", values);
          refreshAll();
          onClose();
        }}
      >
        <TextField name="name" label={t("common.name")} required autoFocus maxLength={100} />
        <SubmitButton busy={form.formState.isSubmitting} />
      </Form>
    </FormDialog>
  );
}
