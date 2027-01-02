import { Check, Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useEditor } from "@/hooks/useEditor";
import { useUser } from "@/hooks/useAuth";
import { formatMoment, formatMomentWithTime, formatRelative, isOverdue } from "@/lib/format";
import type { Activity } from "@/lib/types";
import { cn } from "@/lib/utils";
import { KIND_ICONS, LINK, RecordLinks } from "./shared";

/** One activity: tick it off, open it, or jump to its records. */
export function ActivityRow({ activity, hideLinks }: { activity: Activity; hideLinks?: boolean }) {
  const { t } = useTranslation();
  const user = useUser();
  const { complete } = useEditor();
  const Icon = KIND_ICONS[activity.type];
  const late = !activity.completed && isOverdue(activity.due_date);
  const title = activity.subject || activity.description?.split("\n")[0] || t(`activityType.${activity.type}`);
  const date = activity.completed ? activity.completed_at : activity.due_date;
  return (
    <li className="bg-tile flex items-start gap-3 rounded-2xl p-3">
      {activity.type !== "note" && (
        <button
          type="button"
          role="checkbox"
          aria-checked={activity.completed}
          aria-label={t("activity.markDone", { title })}
          disabled={!activity.can_edit}
          onClick={() => complete(activity)}
          className={cn(
            "border-ring focus-visible:ring-ring/50 relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2 outline-none after:absolute after:-inset-2.5 focus-visible:ring-3 disabled:opacity-40",
            activity.completed ? "bg-primary text-primary-foreground border-primary" : "hover:bg-accent",
          )}
        >
          {activity.completed && <Check className="size-3.5" />}
        </button>
      )}
      <div className="min-w-0 flex-1">
        <Link to={`/activities/${activity.id}`} className={cn("flex items-center gap-1.5 text-sm font-medium", LINK)}>
          <Icon aria-label={t(`activityType.${activity.type}`)} className="text-muted-foreground size-4 shrink-0" />
          <span className="min-w-0 break-words">{title}</span>
          {activity.is_private && <Lock aria-label={t("common.private")} className="text-muted-foreground size-3.5 shrink-0" />}
        </Link>
        <div className="text-muted-foreground mt-0.5 text-xs">
          {!hideLinks && (
            <RecordLinks
              organization={{ id: activity.organization_id, name: activity.organization_name }}
              contact={{ id: activity.contact_id, name: activity.contact_name }}
              deal={{ id: activity.deal_id, name: activity.deal_title }}
            />
          )}
          {activity.assignee_id !== user.id && activity.assignee_name && (
            <span className="before:content-['·_'] first:before:content-none"> {activity.assignee_name}</span>
          )}
        </div>
      </div>
      {date && (
        <time
          dateTime={date}
          title={formatMomentWithTime(date)}
          className={cn("shrink-0 text-xs", late ? "text-alert-text font-medium" : "text-muted-foreground")}
        >
          {activity.completed ? formatMoment(date) : formatRelative(date)}
        </time>
      )}
    </li>
  );
}
