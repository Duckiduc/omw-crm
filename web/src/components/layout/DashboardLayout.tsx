import type { ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Briefcase, Building2, CalendarPlus, CircleDollarSign, Heart, LogOut, Moon, Settings, Sun, UserPlus, type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useTranslation } from "react-i18next";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ContactMode } from "@/contexts/ContactModeContext";
import type { RecordKind } from "@/contexts/EditorContext";
import { useActiveInView } from "@/hooks/useActiveInView";
import { useAuth, useUser } from "@/hooks/useAuth";
import { useContactMode } from "@/hooks/useContactMode";
import { useEditor } from "@/hooks/useEditor";
import { cn } from "@/lib/utils";
import { GlobalSearch } from "./GlobalSearch";
import { Notifications } from "./Notifications";

const NAV = [
  { to: "/dashboard", key: "nav.myDay", professionalOnly: false },
  { to: "/organizations", key: "nav.organizations", professionalOnly: true },
  { to: "/contacts", key: "nav.contacts", professionalOnly: false },
  { to: "/deals", key: "nav.deals", professionalOnly: true },
  { to: "/activities", key: "nav.activities", professionalOnly: false },
] as const;

const QUICK_ADD: { kind: RecordKind; icon: LucideIcon; professionalOnly?: boolean }[] = [
  { kind: "organization", icon: Building2, professionalOnly: true },
  { kind: "contact", icon: UserPlus },
  { kind: "deal", icon: CircleDollarSign, professionalOnly: true },
  { kind: "activity", icon: CalendarPlus },
];

const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const MODE_ITEM = "rounded-full px-3 text-muted-foreground data-pressed:bg-primary data-pressed:text-primary-foreground";
const ROUND = cn("flex size-11 shrink-0 items-center justify-center rounded-full bg-tile transition-colors hover:bg-accent", FOCUS);

function RailButton({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={ROUND}>
      <Icon className="size-4" />
    </button>
  );
}

export function DashboardLayout({ children }: { children?: ReactNode }) {
  const nav = useActiveInView(useLocation().pathname);
  const { t } = useTranslation();
  const { logout } = useAuth();
  const user = useUser();
  const { edit } = useEditor();
  const { mode, setMode, available } = useContactMode();
  const { resolvedTheme, setTheme } = useTheme();
  const inMode = (item: { professionalOnly?: boolean }) => !item.professionalOnly || mode === "professional";
  const isDark = resolvedTheme === "dark";

  return (
    <div className="mx-auto min-h-svh max-w-[110rem] px-4 pb-8 md:px-6">
      <a href="#main" className="bg-primary text-primary-foreground sr-only z-50 rounded-full px-4 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2">
        {t("nav.skip")}
      </a>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-5">
        <Link to="/dashboard" className={cn("rounded-full text-xl tracking-tight", FOCUS)}>
          <span className="font-bold">omw</span>crm
        </Link>
        <nav ref={nav} aria-label={t("nav.main")} className="order-last flex w-full gap-1 overflow-x-auto xl:order-none xl:w-auto">
          {NAV.filter(inMode).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "rounded-full px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-inset sm:px-5",
                  FOCUS,
                  isActive ? "bg-primary text-primary-foreground" : "hover:bg-panel",
                )
              }
            >
              {t(item.key)}
            </NavLink>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2 xl:flex-none">
          <GlobalSearch />
          {available && (
            <ToggleGroup
              aria-label={t("nav.mode")}
              value={[mode]}
              onValueChange={(values: string[]) => values[0] && setMode(values[0] as ContactMode)}
              className="bg-tile hidden gap-0.5 rounded-full p-1 sm:flex"
            >
              <ToggleGroupItem value="professional" aria-label={t("nav.professional")} title={t("nav.professional")} className={MODE_ITEM}>
                <Briefcase className="size-4" />
              </ToggleGroupItem>
              <ToggleGroupItem value="personal" aria-label={t("nav.personal")} title={t("nav.personal")} className={MODE_ITEM}>
                <Heart className="size-4" />
              </ToggleGroupItem>
            </ToggleGroup>
          )}
          <Notifications className={ROUND} />
          <Link to="/profile" title={t("nav.profile")} className={cn("rounded-full", FOCUS)}>
            <PersonAvatar name={`${user.firstName} ${user.lastName}`} className="size-11" />
            <span className="sr-only">{t("nav.profile")}</span>
          </Link>
        </div>
      </header>

      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        <aside
          aria-label={t("nav.shortcuts")}
          className="flex shrink-0 gap-2 overflow-x-auto p-1 md:sticky md:top-4 md:h-[calc(100svh-7.5rem)] md:min-h-[30rem] md:flex-col md:overflow-visible md:p-0"
        >
          {user.role !== "reader" &&
            QUICK_ADD.filter(inMode).map((item) => (
              <RailButton key={item.kind} label={t(`${item.kind}.add`)} icon={item.icon} onClick={() => edit(item.kind)} />
            ))}
          {user.role === "admin" && (
            <NavLink
              to="/admin"
              aria-label={t("nav.settings")}
              title={t("nav.settings")}
              className={({ isActive }) => cn(ROUND, isActive && "bg-primary text-primary-foreground hover:bg-primary")}
            >
              <Settings className="size-4" />
            </NavLink>
          )}
          <div className="flex gap-2 md:mt-auto md:flex-col">
            {available && (
              <div className="sm:hidden">
                <RailButton
                  label={mode === "personal" ? t("nav.professional") : t("nav.personal")}
                  icon={mode === "personal" ? Briefcase : Heart}
                  onClick={() => setMode(mode === "personal" ? "professional" : "personal")}
                />
              </div>
            )}
            <RailButton
              label={isDark ? t("nav.light") : t("nav.dark")}
              icon={isDark ? Sun : Moon}
              onClick={() => setTheme(isDark ? "light" : "dark")}
            />
            <RailButton label={t("nav.logout")} icon={LogOut} onClick={() => void logout()} />
          </div>
        </aside>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
          {children ?? <Outlet />}
        </main>
      </div>
    </div>
  );
}
