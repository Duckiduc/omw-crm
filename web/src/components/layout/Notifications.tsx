import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLoad } from "@/hooks/useData";
import { api } from "@/lib/api";
import { formatMoment, formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Notification {
  id: number;
  kind: "assigned" | "retention";
  activityId: number | null;
  subject: string | null;
  dueDate: string | null;
  data: { by?: string; count?: number } | null;
  createdAt: string;
  readAt: string | null;
}

const CHECK_EVERY = 2 * 60_000;

export function Notifications({ className }: { className: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { data, reload } = useLoad<{ items: Notification[]; unread: number }>("/notifications");
  const unread = data?.unread ?? 0;

  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), CHECK_EVERY);
    return () => clearInterval(timer);
  }, [reload]);

  function toggle(next: boolean) {
    setOpen(next);
    // Marked as read on closing, so new ones stand out while the list is open.
    if (!next && unread > 0) void api.post("/notifications/read").then(reload, () => {});
  }

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger aria-label={t("notifications.label", { count: unread })} title={t("notifications.title")} className={cn("relative", className)}>
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="bg-alert absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[0.7rem] font-semibold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70svh] w-80 max-w-[calc(100vw-2rem)] gap-1 overflow-y-auto rounded-3xl p-3">
        <h2 className="px-2 py-1 font-semibold">{t("notifications.title")}</h2>
        {data?.items.length === 0 && <p className="text-muted-foreground px-2 pb-2 text-sm">{t("notifications.empty")}</p>}
        <ul className="grid gap-1">
          {data?.items.map((item) => (
            <li key={item.id}>
              <Link
                to={item.kind === "retention" ? "/admin/data" : `/activities/${item.activityId}`}
                onClick={() => toggle(false)}
                className={cn("hover:bg-accent focus-visible:ring-ring/50 block rounded-2xl px-3 py-2 text-sm outline-none focus-visible:ring-3", !item.readAt && "bg-accent/60 font-medium")}
              >
                {item.kind === "retention"
                  ? t("notifications.retention", { count: item.data?.count ?? 0 })
                  : t("notifications.assigned", { name: item.data?.by ?? "", subject: item.subject ?? "" })}
                <span className="text-muted-foreground block text-xs font-normal">
                  {item.dueDate ? t("notifications.due", { date: formatRelative(item.dueDate) }) : formatMoment(item.createdAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
