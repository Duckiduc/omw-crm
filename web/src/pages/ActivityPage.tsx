import { useState } from "react";
import { Check, Lock, RotateCcw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { DataState, Facts, PageHeader, Section } from "@/components/Page";
import { RecordActions } from "@/components/records/RecordActions";
import { RecordLinks } from "@/components/records/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useUser } from "@/hooks/useAuth";
import { useAction, useLoad } from "@/hooks/useData";
import { useEditor } from "@/hooks/useEditor";
import { api } from "@/lib/api";
import { formatMomentWithTime, isOverdue } from "@/lib/format";
import type { Activity } from "@/lib/types";

export default function ActivityPage() {
  const { id } = useParams();
  const load = useLoad<Activity>(`/activities/${id}`);
  return <DataState load={load}>{(activity) => <Detail key={activity.id} activity={activity} />}</DataState>;
}

function Detail({ activity: a }: { activity: Activity }) {
  const { t } = useTranslation();
  const { complete } = useEditor();
  const title = a.subject || t(`activityType.${a.type}`);
  return (
    <div className="grid gap-6">
      <PageHeader
        over={
          <span className="flex flex-wrap items-center gap-2">
            {t(`activityType.${a.type}`)}
            {a.type !== "note" && <Badge variant={a.completed ? "default" : "secondary"}>{a.completed ? t("activity.done") : t("activity.toDo")}</Badge>}
            {a.is_private && (
              <Badge variant="outline">
                <Lock /> {t("common.private")}
              </Badge>
            )}
          </span>
        }
        title={title}
      >
        {a.can_edit && (
          <>
            {a.type !== "note" && (
              <Button variant={a.completed ? "outline" : "default"} onClick={() => complete(a)}>
                {a.completed ? <RotateCcw /> : <Check />}
                {a.completed ? t("activity.reopen") : t("activity.completeButton")}
              </Button>
            )}
            <RecordActions kind="activity" record={a} name={title} />
          </>
        )}
      </PageHeader>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section title={t("common.details")}>
          <Facts
            items={[
              [
                t("activity.linkedTo"),
                (a.organization_id || a.contact_id || a.deal_id) && (
                  <RecordLinks
                    key="links"
                    organization={{ id: a.organization_id, name: a.organization_name }}
                    contact={{ id: a.contact_id, name: a.contact_name }}
                    deal={{ id: a.deal_id, name: a.deal_title }}
                  />
                ),
              ],
              [
                t("activity.due"),
                a.due_date && <span key="due" className={!a.completed && isOverdue(a.due_date) ? "text-alert-text" : undefined}>{formatMomentWithTime(a.due_date)}</span>,
              ],
              [t("activity.endTime"), a.end_at && formatMomentWithTime(a.end_at)],
              [t("activity.doneOn"), a.completed_at && formatMomentWithTime(a.completed_at)],
              [t("activity.direction"), a.direction && t(`direction.${a.direction}`)],
              [t("activity.assignee"), a.type !== "note" && a.assignee_name],
              [t("activity.author"), a.owner_name],
              [t("activity.details"), a.description],
            ]}
          />
        </Section>
        <Comments activity={a} />
      </div>
    </div>
  );
}

interface Comment {
  id: number;
  content: string;
  createdAt: string;
  userId: number;
  authorName: string;
}

function Comments({ activity }: { activity: Activity }) {
  const { t } = useTranslation();
  const user = useUser();
  const { run, busy } = useAction();
  const load = useLoad<{ notes: Comment[] }>(`/activity-notes/activity/${activity.id}`);
  const [text, setText] = useState("");
  return (
    <Section title={t("activity.comments")}>
      <DataState load={load} rows={1}>
        {({ notes }) => (
          <ul className="grid gap-2">
            {notes.map((note) => (
              <li key={note.id} className="bg-tile flex items-start gap-2 rounded-2xl p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="break-words whitespace-pre-line">{note.content}</p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    {note.authorName} · {formatMomentWithTime(note.createdAt)}
                  </p>
                </div>
                {note.userId === user.id && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    disabled={busy}
                    aria-label={t("activity.deleteComment")}
                    onClick={() => void run(() => api.delete(`/activity-notes/${note.id}`), t("common.deleted"))}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </DataState>
      {user.role !== "reader" && (
        <form
          className="mt-3 grid gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run(() => api.post("/activity-notes", { activityId: activity.id, content: text.trim() }))) setText("");
          }}
        >
          <Textarea aria-label={t("activity.addComment")} placeholder={t("activity.addComment")} value={text} onChange={(e) => setText(e.target.value)} rows={2} />
          <Button type="submit" variant="outline" disabled={busy || !text.trim()} className="justify-self-start">
            {t("common.add")}
          </Button>
        </form>
      )}
    </Section>
  );
}
