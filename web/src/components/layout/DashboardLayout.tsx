import { type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Building2,
  DollarSign,
  ListChecks,
  Share2,
  ShieldCheck,
  LogOut,
  User as UserIcon,
  Briefcase,
  Heart,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAuth } from "@/hooks/useAuth";
import { useContactMode } from "@/hooks/useContactMode";
import type { ContactMode } from "@/contexts/ContactModeContext";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/contacts", label: "Contacts", icon: Users },
  { to: "/organizations", label: "Organizations", icon: Building2, professionalOnly: true },
  { to: "/deals", label: "Deals", icon: DollarSign, professionalOnly: true },
  { to: "/activities", label: "Activities", icon: ListChecks },
  { to: "/shared", label: "Shared Items", icon: Share2 },
];

export function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { mode, setMode } = useContactMode();
  const location = useLocation();
  const navItems = NAV_ITEMS.filter((item) => !item.professionalOnly || mode === "professional");

  return (
    <SidebarProvider>
      <Sidebar>
        <SidebarHeader>
          <div className="px-2 py-1 text-lg font-semibold">OMW CRM</div>
          <div className="px-2 pb-1">
            <ToggleGroup
              value={[mode]}
              onValueChange={(values: string[]) => values[0] && setMode(values[0] as ContactMode)}
              className="grid w-full grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5"
            >
              <ToggleGroupItem
                value="professional"
                className="rounded-md text-muted-foreground data-pressed:bg-background data-pressed:text-foreground data-pressed:shadow-sm"
              >
                <Briefcase className="size-4" />
                Professional
              </ToggleGroupItem>
              <ToggleGroupItem
                value="personal"
                className="rounded-md text-muted-foreground data-pressed:bg-background data-pressed:text-foreground data-pressed:shadow-sm"
              >
                <Heart className="size-4" />
                Personal
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {navItems.map((item) => (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      render={<Link to={item.to} />}
                      isActive={location.pathname.startsWith(item.to)}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
                {user?.role === "admin" && (
                  <SidebarMenuItem>
                    <SidebarMenuButton render={<Link to="/admin" />} isActive={location.pathname.startsWith("/admin")}>
                      <ShieldCheck />
                      <span>Admin Panel</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <Separator className="mb-2" />
          <div className="flex items-center gap-2 px-2 py-1 text-sm">
            <UserIcon className="size-4 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">
                {user?.firstName} {user?.lastName}
              </span>
              <span className="text-muted-foreground truncate text-xs">{user?.email}</span>
            </div>
          </div>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton render={<Link to="/profile" />}>
                <UserIcon />
                <span>Profile</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={() => logout()}>
                <LogOut />
                <span>Logout</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger />
        </header>
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
