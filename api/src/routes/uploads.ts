import { Hono } from "hono";
import { query } from "../db/client.ts";
import { authenticateToken } from "../middleware/auth.ts";
import type { AppVariables } from "../types/hono.ts";
import { visibleContacts } from "../utils/access.ts";
import { notFound } from "../utils/errors.ts";
import { photosDir } from "../utils/storage.ts";

/** Contact photos, shown to whoever can see the contact. */
const uploads = new Hono<{ Variables: AppVariables }>();
uploads.use(authenticateToken);

const CONTENT_TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

uploads.get("/contacts/:filename", async (c) => {
  const filename = c.req.param("filename");
  const contentType = CONTENT_TYPES[filename.split(".").pop() ?? ""];
  if (!/^[a-zA-Z0-9._-]+$/.test(filename) || !contentType) throw notFound("Photo");
  const owners = await query(
    `SELECT 1 FROM contacts c WHERE c.photo_url = $1 AND ${visibleContacts(c.get("user"))}`,
    [`/api/uploads/contacts/${filename}`],
  );
  if (owners.length === 0) throw notFound("Photo");
  try {
    return new Response(await Deno.readFile(`${photosDir}/${filename}`), {
      headers: { "Content-Type": contentType, "Cache-Control": "private, max-age=3600" },
    });
  } catch {
    throw notFound("Photo");
  }
});

export default uploads;
