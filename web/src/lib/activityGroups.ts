import { isActivityOverdue } from "@/lib/dashboard";
import type { Activity } from "@/lib/types/activity";

export interface ActivityGroup {
  id: "overdue" | "today" | "week" | "later" | "undated" | "completed";
  label: string;
  activities: Activity[];
}

/** Sorts activities into agenda sections, leaving out empty ones. */
export function groupActivities(activities: Activity[]): ActivityGroup[] {
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const nextWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 8);

  const groups: ActivityGroup[] = [
    { id: "overdue", label: "Overdue", activities: [] },
    { id: "today", label: "Today", activities: [] },
    { id: "week", label: "Next 7 days", activities: [] },
    { id: "later", label: "Later", activities: [] },
    { id: "undated", label: "No date", activities: [] },
    { id: "completed", label: "Completed", activities: [] },
  ];
  const groupFor = (activity: Activity): ActivityGroup["id"] => {
    if (activity.completed) return "completed";
    if (!activity.due_date) return "undated";
    if (isActivityOverdue(activity)) return "overdue";
    const due = new Date(activity.due_date);
    if (due < tomorrow) return "today";
    return due < nextWeek ? "week" : "later";
  };
  for (const activity of activities) {
    groups.find((g) => g.id === groupFor(activity))!.activities.push(activity);
  }

  const time = (value: string | null) => (value ? new Date(value).getTime() : 0);
  for (const group of groups) {
    group.activities.sort((a, b) =>
      group.id === "completed" ? time(b.updated_at) - time(a.updated_at) : time(a.due_date) - time(b.due_date),
    );
  }
  return groups.filter((g) => g.activities.length > 0);
}
