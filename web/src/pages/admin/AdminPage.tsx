import { useTranslation } from "react-i18next";
import { Navigate, NavLink, useParams } from "react-router-dom";
import { PageHeader } from "@/components/Page";
import { useActiveInView } from "@/hooks/useActiveInView";
import { useUser } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { AuditTab } from "./AuditTab";
import { DataTab } from "./DataTab";
import { MailTab } from "./MailTab";
import { PipelineTab } from "./PipelineTab";
import { SettingsTab } from "./SettingsTab";
import { SystemTab } from "./SystemTab";
import { UsersTab } from "./UsersTab";

const TABS = {
  users: UsersTab,
  workspace: SettingsTab,
  pipeline: PipelineTab,
  mail: MailTab,
  data: DataTab,
  audit: AuditTab,
  system: SystemTab,
};
type Tab = keyof typeof TABS;

export default function AdminPage() {
  const { t } = useTranslation();
  const user = useUser();
  const tab = (useParams().tab ?? "users") as Tab;
  const row = useActiveInView(tab);
  const Content = TABS[tab];
  if (user.role !== "admin") return <Navigate to="/dashboard" replace />;
  if (!Content) return <Navigate to="/admin" replace />;
  return (
    <div className="grid gap-6">
      <PageHeader over={user.workspace.name} title={t("nav.settings")} />
      <nav ref={row} aria-label={t("nav.settings")} className="-mx-1 flex gap-1.5 overflow-x-auto p-1">
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <NavLink
            key={key}
            to={`/admin/${key}`}
            aria-current={key === tab ? "page" : undefined}
            className={cn(
              "focus-visible:ring-ring/50 shrink-0 rounded-full px-4 py-2 text-sm font-medium outline-none focus-visible:ring-3",
              key === tab ? "bg-primary text-primary-foreground" : "bg-panel hover:bg-tile",
            )}
          >
            {t(`admin.${key}`)}
          </NavLink>
        ))}
      </nav>
      <Content />
    </div>
  );
}
