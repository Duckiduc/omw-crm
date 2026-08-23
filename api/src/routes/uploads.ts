import { Hono } from "hono";
import { authenticateToken } from "../middleware/auth.ts";
import type { AppVariables } from "../types/hono.ts";

const uploads = new Hono<{ Variables: AppVariables }>();
uploads.use(authenticateToken);

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

const CONTACTS_DIR = new URL("../../uploads/contacts", import.meta.url).pathname;

uploads.get("/contacts/:filename", async (c) => {
  const filename = c.req.param("filename");
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    return c.json({ message: "Not found" }, 404);
  }
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const contentType = CONTENT_TYPES[ext];
  if (!contentType) {
    return c.json({ message: "Not found" }, 404);
  }

  try {
    const bytes = await Deno.readFile(`${CONTACTS_DIR}/${filename}`);
    return new Response(bytes, { headers: { "Content-Type": contentType } });
  } catch {
    return c.json({ message: "Not found" }, 404);
  }
});

export default uploads;
