import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { serveStatic } from "hono/deno";
import { rateLimit } from "./middleware/rateLimit.ts";
import auth from "./routes/auth.ts";
import contacts from "./routes/contacts.ts";
import organizations from "./routes/organizations.ts";
import deals from "./routes/deals.ts";
import activities from "./routes/activities.ts";
import contactNotes from "./routes/contactNotes.ts";
import contactImportantDates from "./routes/contactImportantDates.ts";
import contactRelationships from "./routes/contactRelationships.ts";
import contactGiftIdeas from "./routes/contactGiftIdeas.ts";
import activityNotes from "./routes/activityNotes.ts";
import admin from "./routes/admin.ts";
import shares from "./routes/shares.ts";
import uploads from "./routes/uploads.ts";
import { env } from "./config/env.ts";
import type { AppVariables } from "./types/hono.ts";

const app = new Hono<{ Variables: AppVariables }>();

app.use(secureHeaders());
app.use(rateLimit);
// Phone exports embed contact photos, so they get far bigger than anything else.
const IMPORT_PATH = "/api/contacts/import/preview";
const importLimit = bodyLimit({
  maxSize: 50 * 1024 * 1024,
  onError: (c) => c.json({ message: "This file is too large. The limit is 50 MB." }, 413),
});
const defaultLimit = bodyLimit({ maxSize: 10 * 1024 * 1024 });
app.use((c, next) => (c.req.path === IMPORT_PATH ? importLimit : defaultLimit)(c, next));

app.get("/health", (c) => c.json({ status: "OK", timestamp: new Date().toISOString() }));
app.get("/api/health", (c) => c.json({ status: "OK", timestamp: new Date().toISOString() }));

app.route("/api/auth", auth);
app.route("/api/contacts", contacts);
app.route("/api/organizations", organizations);
app.route("/api/deals", deals);
app.route("/api/activities", activities);
app.route("/api/contact-notes", contactNotes);
app.route("/api/contact-important-dates", contactImportantDates);
app.route("/api/contact-relationships", contactRelationships);
app.route("/api/contact-gift-ideas", contactGiftIdeas);
app.route("/api/activity-notes", activityNotes);
app.route("/api/admin", admin);
app.route("/api/shares", shares);
app.route("/api/uploads", uploads);

// Production: serve the built frontend from the same process/port (see
// "Unified architecture" — Vite's dev proxy plays this role in development).
const STATIC_ROOT = new URL("../../web/dist", import.meta.url).pathname;

app.use("/*", serveStatic({ root: STATIC_ROOT }));

app.get("*", (c, next) => {
  if (c.req.path.startsWith("/api")) return next();
  return serveStatic({ root: STATIC_ROOT, path: "index.html" })(c, next);
});

app.notFound((c) => c.json({ message: "Not found" }, 404));

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return err.getResponse();
  }
  console.error(err);
  const message = env.isProduction ? "Internal server error" : err.message;
  return c.json({ message }, 500);
});

export default app;
