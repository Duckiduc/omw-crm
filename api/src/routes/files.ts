import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import type { AppVariables } from "../types/hono.ts";
import { checkLinks, manages, visibleAttachments } from "../utils/access.ts";
import { audit } from "../utils/audit.ts";
import { badRequest, forbidden, idParam, notFound } from "../utils/errors.ts";
import { deleteStoredFiles, filesDir, storeFile } from "../utils/storage.ts";

/** Files attached to companies, contacts and deals. */
const files = new Hono<{ Variables: AppVariables }>();
files.use(authenticateToken);

export const MAX_FILE_SIZE = 25 * 1024 * 1024;

interface AttachmentRow {
  id: number;
  filename: string;
  stored_name: string;
  content_type: string;
  size: number;
  can_edit: boolean;
}

files.post("/", async (c) => {
  const user = c.get("user");
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File) || file.size === 0) throw badRequest("file_required", "Choose a file");
  if (file.size > MAX_FILE_SIZE) throw badRequest("file_too_large", "The limit is 25 MB");
  const id = (name: string) => (typeof body[name] === "string" && /^\d+$/.test(body[name]) ? Number(body[name]) : null);
  const { contact, organization, deal } = await checkLinks(user, {
    contactId: id("contactId"),
    organizationId: id("organizationId"),
    dealId: id("dealId"),
  });
  if (!contact && !organization && !deal) throw badRequest("link_required", "Attach the file to a record");

  // The original name is only ever shown, never used as a path.
  const storedName = crypto.randomUUID();
  await storeFile(filesDir, storedName, file);
  const [created] = await query<AttachmentRow>(
    `INSERT INTO attachments (workspace_id, organization_id, contact_id, deal_id, filename, stored_name,
       content_type, size, owner_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [
      user.workspace_id,
      organization?.id ?? deal?.organization_id ?? contact?.organization_id ?? null,
      contact?.id ?? deal?.contact_id ?? null,
      deal?.id ?? null,
      file.name.slice(-255) || "file",
      storedName,
      (file.type || "application/octet-stream").slice(0, 150),
      file.size,
      user.id,
    ],
  );
  return c.json({ id: created.id, filename: created.filename, size: created.size }, 201);
});

files.get("/:id", async (c) => {
  const [row] = await query<AttachmentRow>(
    `SELECT f.* FROM attachments f WHERE f.id = $1 AND ${visibleAttachments(c.get("user"))}`,
    [idParam(c)],
  );
  if (!row) throw notFound("File");
  const file = await Deno.open(`${filesDir}/${row.stored_name}`).catch(() => null);
  if (!file) throw notFound("File");
  // Always downloaded, never opened in the app's own origin: an uploaded page could run scripts there.
  return new Response(file.readable, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(row.size),
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.filename)}`,
    },
  });
});

files.delete("/:id", async (c) => {
  const user = c.get("user");
  const [row] = await query<AttachmentRow>(
    `SELECT f.*, ${manages(user, "f.owner_id")} AS can_edit FROM attachments f
     WHERE f.id = $1 AND ${visibleAttachments(user)}`,
    [idParam(c)],
  );
  if (!row) throw notFound("File");
  if (!row.can_edit) throw forbidden();
  await query("DELETE FROM attachments WHERE id = $1", [row.id]);
  await deleteStoredFiles([row.stored_name]);
  await audit(user, { action: "delete", type: "file", id: row.id, old: { filename: row.filename } });
  return c.json({ message: "File deleted" });
});

export default files;
