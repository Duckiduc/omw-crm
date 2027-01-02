import { query } from "../db/client.ts";
import { loadSessionUser } from "../middleware/auth.ts";
import { loadMyDay } from "../routes/workday.ts";
import type { WorkspaceRow } from "../types/db.ts";
import { appUrl, queueMail, sendNow } from "../utils/mailer.ts";
import { messages } from "../utils/messages.ts";
import { RETENTION_FROM } from "../utils/privacy.ts";

/**
 * Background work, checked every minute. Each job first claims what it is
 * about to do in the database, so running it twice never does it twice.
 */
const TICK_MS = 60_000;
const MAX_ATTEMPTS = 6;
const MORNING = { from: 7, until: 12 };
const BATCH = 25;

/** Sends waiting emails. A failure is tried again after 5, 10, 20… minutes. */
export async function sendQueuedMail(): Promise<void> {
  const claimed = await query<{ id: number; recipient: string; subject: string; body: string }>(
    `UPDATE email_queue SET attempts = attempts + 1, next_attempt_at = NOW() + INTERVAL '5 minutes' * 2 ^ attempts
     WHERE id IN (SELECT id FROM email_queue WHERE next_attempt_at <= NOW() AND attempts < ${MAX_ATTEMPTS}
       ORDER BY id LIMIT ${BATCH} FOR UPDATE SKIP LOCKED)
     RETURNING id, recipient, subject, body`,
  );
  for (const mail of claimed) {
    try {
      await sendNow({ to: mail.recipient, subject: mail.subject, text: mail.body });
      await query("DELETE FROM email_queue WHERE id = $1", [mail.id]);
    } catch (error) {
      await query("UPDATE email_queue SET last_error = $1 WHERE id = $2", [
        error instanceof Error ? error.message : String(error),
        mail.id,
      ]);
    }
  }
}

const SHOWN = 8;

export async function morningEmail(userId: number, sessionVersion: number, url: string) {
  const user = await loadSessionUser(userId, sessionVersion);
  if (!user) return null;
  const day = await loadMyDay(user);
  const count = day.overdue.total + day.today.total + day.noNextStep.total;
  if (count === 0) return null;
  const text = messages(user.language ?? user.workspace.language);
  const section = (title: string, { total, items }: { total: number; items: Record<string, unknown>[] }) => {
    if (total === 0) return [];
    const lines = items.slice(0, SHOWN).map((item) => {
      const label = String(item.subject || item.title || item.description || "").split("\n")[0].slice(0, 120);
      return `- ${[label, item.contact_name, item.organization_name].filter(Boolean).join(" · ")}`;
    });
    if (total > SHOWN) lines.push(`- ${text.more(total - SHOWN)}`);
    return [`${title} (${total})`, ...lines, ""];
  };
  return {
    to: user.email,
    subject: text.morningSubject(count),
    text: [
      ...section(text.overdue, day.overdue),
      ...section(text.today, day.today),
      ...section(text.noNextStep, day.noNextStep),
      `${text.openMyDay}: ${url}/dashboard`,
      "",
      text.turnOff,
    ].join("\n"),
  };
}

/** Weekday mornings, once per person. */
export async function queueMorningEmails(now = new Date()): Promise<void> {
  const url = await appUrl();
  if (!url) return;
  for (const workspace of await query<WorkspaceRow>("SELECT * FROM workspaces")) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: workspace.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        hourCycle: "h23",
        weekday: "short",
      }).formatToParts(now).map((part) => [part.type, part.value]),
    );
    const hour = Number(parts.hour);
    if (["Sat", "Sun"].includes(parts.weekday) || hour < MORNING.from || hour >= MORNING.until) continue;
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const claimed = await query<{ id: number; session_version: number }>(
      `UPDATE users SET morning_email_sent_on = $1::date WHERE id IN (
         SELECT u.id FROM users u JOIN workspace_members m ON m.user_id = u.id
         WHERE m.workspace_id = $2 AND u.morning_email AND u.deactivated_at IS NULL
           AND u.morning_email_sent_on IS DISTINCT FROM $1::date
         ORDER BY u.id LIMIT ${BATCH} FOR UPDATE OF u SKIP LOCKED)
       RETURNING id, session_version`,
      [today, workspace.id],
    );
    for (const user of claimed) {
      const mail = await morningEmail(user.id, user.session_version, url);
      if (mail) await queueMail(mail);
    }
  }
}

async function claimOnce(key: string, period: string): Promise<boolean> {
  const rows = await query(
    `INSERT INTO system_settings (setting_key, setting_value) VALUES ($1, $2)
     ON CONFLICT (setting_key) DO UPDATE SET setting_value = $2, updated_at = NOW()
       WHERE system_settings.setting_value <> $2 RETURNING id`,
    [key, period],
  );
  return rows.length > 0;
}

/** Once a month, tells administrators when people are due to be deleted. */
export async function remindRetention(month: string): Promise<void> {
  if (!(await claimOnce("retention_reminder", month))) return;
  await query(
    `INSERT INTO notifications (user_id, kind, data)
     SELECT m.user_id, 'retention', jsonb_build_object('count', due.count)
     FROM (SELECT c.workspace_id, COUNT(*)::int AS count FROM ${RETENTION_FROM} GROUP BY 1) due
     JOIN workspace_members m ON m.workspace_id = due.workspace_id AND m.role = 'admin'
     JOIN users u ON u.id = m.user_id AND u.deactivated_at IS NULL`,
  );
}

export async function cleanUp(today: string): Promise<void> {
  if (!(await claimOnce("daily_clean_up", today))) return;
  await query("DELETE FROM audit_log WHERE created_at < NOW() - INTERVAL '12 months'");
  await query("DELETE FROM notifications WHERE created_at < NOW() - INTERVAL '90 days'");
  await query("DELETE FROM account_links WHERE expires_at < NOW() - INTERVAL '30 days'");
  await query("DELETE FROM email_queue WHERE created_at < NOW() - INTERVAL '7 days'");
}

export async function tick(now = new Date()): Promise<void> {
  const today = now.toISOString().slice(0, 10);
  const jobs = {
    clean_up: () => cleanUp(today),
    retention: () => remindRetention(today.slice(0, 7)),
    morning_emails: () => queueMorningEmails(now),
    send_mail: sendQueuedMail,
  };
  for (const [name, job] of Object.entries(jobs)) {
    // One failing job must not stop the others.
    await job().catch((error) => console.error(`Background job ${name} failed:`, error));
  }
}

export function startJobs(): void {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    await tick().finally(() => running = false);
  }, TICK_MS);
}
