import { type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  CalendarPlus,
  CircleDollarSign,
  Heart,
  LogOut,
  Moon,
  Share2,
  ShieldCheck,
  Sun,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { PersonAvatar } from "@/components/dashboard/PersonAvatar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAuth } from "@/hooks/useAuth";
import { useContactMode } from "@/hooks/useContactMode";
import type { ContactMode } from "@/contexts/ContactModeContext";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/contacts", label: "Contacts" },
  { to: "/organizations", label: "Organizations", professionalOnly: true },
  { to: "/deals", label: "Deals", professionalOnly: true },
  { to: "/activities", label: "Activities" },
];

const QUICK_ADD = [
  { to: "/contacts", label: "Add contact", icon: UserPlus },
  { to: "/organizations", label: "Add organization", icon: Building2, professionalOnly: true },
  { to: "/deals", label: "Add deal", icon: CircleDollarSign, professionalOnly: true },
  { to: "/activities", label: "Add activity", icon: CalendarPlus },
];

const FOCUS = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const MODE_ITEM =
  "rounded-full px-3 text-muted-foreground data-pressed:bg-primary data-pressed:text-primary-foreground";

function railClass(active = false) {
  return cn(
    "flex size-11 shrink-0 items-center justify-center rounded-full transition-colors",
    FOCUS,
    active ? "bg-primary text-primary-foreground" : "bg-tile hover:bg-accent",
  );
}

function RailLink({
  to,
  label,
  icon: Icon,
  active,
  state,
}: {
  to: string;
  label: string;
  icon: LucideIcon;
  active?: boolean;
  state?: unknown;
}) {
  return (
    <Link to={to} state={state} aria-label={label} title={label} className={railClass(active)}>
      <Icon className="size-4" />
    </Link>
  );
}

function RailButton({ label, icon: Icon, onClick }: { label: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={railClass()}>
      <Icon className="size-4" />
    </button>
  );
}

export function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { mode, setMode } = useContactMode();
  const { resolvedTheme, setTheme } = useTheme();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const inMode = (item: { professionalOnly?: boolean }) => !item.professionalOnly || mode === "professional";
  const isDark = resolvedTheme === "dark";

  return (
    <div className="mx-auto min-h-svh max-w-[110rem] px-4 pb-8 md:px-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-5">
        <Link to="/dashboard" className={cn("rounded-full text-xl tracking-tight", FOCUS)}>
          <span className="font-bold">omw</span>crm
        </Link>
        <nav aria-label="Main" className="order-last flex w-full gap-1 overflow-x-auto xl:order-none xl:w-auto">
          {NAV_ITEMS.filter(inMode).map((item) => {
            const active = pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-5 py-3 text-sm font-medium transition-colors focus-visible:ring-inset",
                  FOCUS,
                  active ? "bg-primary text-primary-foreground" : "hover:bg-panel",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <ToggleGroup
            aria-label="Contact mode"
            value={[mode]}
            onValueChange={(values: string[]) => values[0] && setMode(values[0] as ContactMode)}
            className="bg-tile gap-0.5 rounded-full p-1"
          >
            <ToggleGroupItem value="professional" aria-label="Professional" className={MODE_ITEM}>
              <Briefcase className="size-4" />
              <span className="hidden sm:inline">Professional</span>
            </ToggleGroupItem>
            <ToggleGroupItem value="personal" aria-label="Personal" className={MODE_ITEM}>
              <Heart className="size-4" />
              <span className="hidden sm:inline">Personal</span>
            </ToggleGroupItem>
          </ToggleGroup>
          <Link to="/profile" aria-label="Your profile" title="Your profile" className={cn("rounded-full", FOCUS)}>
            <PersonAvatar name={`${user?.firstName ?? ""} ${user?.lastName ?? ""}`} className="size-11" />
          </Link>
        </div>
      </header>

      <div className="flex flex-col gap-4 md:flex-row md:gap-6">
        <aside
          aria-label="Shortcuts"
          className="flex shrink-0 gap-2 overflow-x-auto p-1 md:sticky md:top-4 md:h-[calc(100svh-7.5rem)] md:min-h-[34rem] md:flex-col md:overflow-visible md:p-0"
        >
          <RailButton label="Go back" icon={ArrowLeft} onClick={() => navigate(-1)} />
          {QUICK_ADD.filter(inMode).map((item) => (
            <RailLink key={item.to} to={item.to} label={item.label} icon={item.icon} state={{ openForm: true }} />
          ))}
          <RailLink to="/shared" label="Shared items" icon={Share2} active={pathname.startsWith("/shared")} />
          {user?.role === "admin" && (
            <RailLink to="/admin" label="Admin panel" icon={ShieldCheck} active={pathname.startsWith("/admin")} />
          )}
          <div className="flex gap-2 md:mt-auto md:flex-col">
            <RailButton
              label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              icon={isDark ? Sun : Moon}
              onClick={() => setTheme(isDark ? "light" : "dark")}
            />
            <RailButton label="Log out" icon={LogOut} onClick={() => logout()} />
          </div>
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
