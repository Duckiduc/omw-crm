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
import contactImportantDates from "./routes/contactImportantDates.ts";
import contactRelationships from "./routes/contactRelationships.ts";
import contactGiftIdeas from "./routes/contactGiftIdeas.ts";
import activityNotes from "./routes/activityNotes.ts";
import admin from "./routes/admin.ts";
import files, { MAX_FILE_SIZE } from "./routes/files.ts";
import imports from "./routes/imports.ts";
import members from "./routes/members.ts";
import merge from "./routes/merge.ts";
import notifications from "./routes/notifications.ts";
import privacy from "./routes/privacy.ts";
import setup from "./routes/setup.ts";
import system from "./routes/system.ts";
import workday from "./routes/workday.ts";
import { ApiError } from "./utils/errors.ts";
import uploads from "./routes/uploads.ts";
import { env } from "./config/env.ts";
import type { AppVariables } from "./types/hono.ts";

const app = new Hono<{ Variables: AppVariables }>();

app.use(secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    // Styles are also set from scripts, by the charts and the drag and drop.
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", "data:", "blob:"],
    fontSrc: ["'self'", "data:"],
    objectSrc: ["'none'"],
    baseUri: ["'self'"],
    frameAncestors: ["'none'"],
  },
}));
app.use("/api/*", rateLimit);

const MB = 1024 * 1024;
const limits: Record<string, number> = {
  // Phone exports embed contact photos, so they get far bigger than anything else.
  "/api/imports/preview": 50 * MB,
  "/api/files": MAX_FILE_SIZE + MB,
};
app.use((c, next) => {
  const maxSize = limits[c.req.path] ?? 10 * MB;
  return bodyLimit({
    maxSize,
    onError: (c) => c.json({ code: "file_too_large", message: "This file is too large" }, 413),
  })(c, next);
});

app.get("/health", (c) => c.json({ status: "OK", timestamp: new Date().toISOString() }));
app.get("/api/health", (c) => c.json({ status: "OK", timestamp: new Date().toISOString() }));

app.route("/api/setup", setup);
app.route("/api/auth", auth);
app.route("/api/contacts", contacts);
app.route("/api/organizations", organizations);
app.route("/api/deals", deals);
app.route("/api/activities", activities);
app.route("/api/contact-important-dates", contactImportantDates);
app.route("/api/contact-relationships", contactRelationships);
app.route("/api/contact-gift-ideas", contactGiftIdeas);
app.route("/api/activity-notes", activityNotes);
app.route("/api/admin", admin);
app.route("/api/files", files);
app.route("/api/imports", imports);
app.route("/api/members", members);
app.route("/api/merge", merge);
app.route("/api/notifications", notifications);
app.route("/api/privacy", privacy);
app.route("/api/system", system);
app.route("/api/uploads", uploads);
app.route("/api", workday);

// Production: serve the built frontend from the same process/port (see
// "Unified architecture" — Vite's dev proxy plays this role in development).
const STATIC_ROOT = new URL("../../web/dist", import.meta.url).pathname;

app.use("/*", serveStatic({ root: STATIC_ROOT }));

app.get("*", (c, next) => {
  if (c.req.path.startsWith("/api")) return next();
  return serveStatic({ root: STATIC_ROOT, path: "index.html" })(c, next);
});

app.notFound((c) => c.json({ code: "not_found", message: "Not found" }, 404));

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return c.json({ code: err.code, message: err.message, details: err.details }, err.status);
  }
  if (err instanceof HTTPException) {
    return err.getResponse();
  }
  console.error(err);
  const message = env.isProduction ? "Internal server error" : err.message;
  return c.json({ code: "server_error", message }, 500);
});

export default app;
