import { Hono } from "hono";
import { env } from "../config/env.ts";
import { query, withTransaction } from "../db/client.ts";
import { insertSample } from "../db/sample.ts";
import { authenticateToken, requireAdmin } from "../middleware/auth.ts";
import type { AppVariables } from "../types/hono.ts";
import { audit } from "../utils/audit.ts";
import { badRequest } from "../utils/errors.ts";
import { exportWorkspace } from "../utils/exportWorkspace.ts";
import { EXCHANGE } from "../utils/history.ts";
import { getMailSettings } from "../utils/mailer.ts";
import { latestVersion, VERSION } from "../utils/version.ts";
import { NO_NEXT_STEP } from "./deals.ts";

const system = new Hono<{ Variables: AppVariables }>();
system.use(authenticateToken);
system.use(requireAdmin);

async function lastBackup(): Promise<{ at: string; size: number } | null> {
  try {
    const entries: { at: Date; size: number }[] = [];
    for await (const entry of Deno.readDir(env.backupsDir)) {
      if (!entry.isFile || !entry.name.endsWith(".tar.gz")) continue;
      const info = await Deno.stat(`${env.backupsDir}/${entry.name}`);
      if (info.mtime) entries.push({ at: info.mtime, size: info.size });
    }
    entries.sort((a, b) => b.at.getTime() - a.at.getTime());
    return entries[0] ? { at: entries[0].at.toISOString(), size: entries[0].size } : null;
  } catch {
    return null;
  }
}

system.get("/", async (c) => {
  const { workspace } = c.get("user");
  const [backup, mail, [queue], latest] = await Promise.all([
    lastBackup(),
    getMailSettings(),
    query<{ waiting: number; failing: number; lastError: string | null }>(
      `SELECT COUNT(*)::int AS waiting, COUNT(*) FILTER (WHERE last_error IS NOT NULL)::int AS failing,
         MAX(last_error) AS "lastError" FROM email_queue`,
    ),
    workspace.version_check ? latestVersion() : null,
  ]);
  return c.json({
    version: VERSION,
    versionCheck: workspace.version_check,
    latestVersion: latest,
    lastBackup: backup,
    mail: { configured: mail !== null, ...queue },
  });
});

/** How the team uses the app. Shown here only: nothing is sent to anyone. */
system.get("/usage", async (c) => {
  const [figures] = await query(
    `SELECT
       (SELECT COUNT(*) FROM workspace_members m JOIN users u ON u.id = m.user_id
         WHERE m.workspace_id = w.id AND m.role <> 'reader' AND u.deactivated_at IS NULL)::int AS "users",
       (SELECT COUNT(DISTINCT person) FROM (
         SELECT owner_id AS person FROM activities WHERE workspace_id = w.id AND created_at > NOW() - INTERVAL '7 days'
         UNION SELECT assignee_id FROM activities WHERE workspace_id = w.id AND completed_at > NOW() - INTERVAL '7 days'
         UNION SELECT user_id FROM audit_log WHERE workspace_id = w.id AND created_at > NOW() - INTERVAL '7 days'
           AND action IN ('create', 'update')
       ) x JOIN users u ON u.id = x.person AND u.deactivated_at IS NULL
         JOIN workspace_members m ON m.user_id = u.id AND m.role <> 'reader')::int AS "activeUsers",
       (SELECT COUNT(*) FROM deals d JOIN deal_stages s ON s.id = d.stage_id
         WHERE d.workspace_id = w.id AND s.kind = 'open')::int AS "openDeals",
       (SELECT COUNT(*) FROM deals d JOIN deal_stages s ON s.id = d.stage_id
         WHERE d.workspace_id = w.id AND s.kind = 'open' AND NOT ${NO_NEXT_STEP})::int AS "dealsWithNextStep",
       (SELECT COUNT(*) FROM organizations WHERE workspace_id = w.id AND type = 'customer')::int AS "customers",
       (SELECT COUNT(*) FROM organizations o WHERE o.workspace_id = w.id AND o.type = 'customer' AND EXISTS (
         SELECT 1 FROM activities a WHERE a.organization_id = o.id AND a.completed AND a.type IN ${EXCHANGE}
           AND a.completed_at > NOW() - INTERVAL '90 days'))::int AS "customersInTouch",
       w.created_at AS "startedAt",
       (SELECT MIN(created_at) FROM import_batches WHERE workspace_id = w.id AND kind <> 'sample') AS "firstImportAt",
       (SELECT MIN(created_at) FROM deals WHERE workspace_id = w.id AND import_batch_id IS NULL) AS "firstDealAt"
     FROM workspaces w WHERE w.id = $1`,
    [c.get("user").workspace_id],
  );
  return c.json(figures);
});

system.get("/export", async (c) => {
  const user = c.get("user");
  await audit(user, { action: "export", type: "workspace" });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(exportWorkspace(user), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="omw-crm-${date}.zip"`,
    },
  });
});

/** Only offered while the workspace is empty, so invented customers never mix with real ones. */
system.post("/sample", async (c) => {
  const user = c.get("user");
  await withTransaction(async (tx) => {
    await tx("SELECT 1 FROM workspaces WHERE id = $1 FOR UPDATE", [user.workspace_id]);
    const used = await tx("SELECT 1 FROM organizations WHERE workspace_id = $1 LIMIT 1", [user.workspace_id]);
    if (used.length > 0) throw badRequest("workspace_not_empty", "Sample data is for an empty workspace");
    await insertSample(tx, user, user.language ?? user.workspace.language);
  });
  return c.json({ message: "Sample data added" }, 201);
});

export default system;
