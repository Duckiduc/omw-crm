import { assertEquals, assertStringIncludes } from "@std/assert";
import { pool, query } from "../src/db/client.ts";
import { cleanUp, queueMorningEmails, remindRetention, sendQueuedMail } from "../src/jobs/scheduler.ts";
import { resetDb } from "./_helpers/testDb.ts";
import { client, createUser, type TestUser } from "./_helpers/users.ts";

/** A mail server just good enough to receive messages. */
function mailCatcher() {
  const listener = Deno.listen({ port: 0, hostname: "127.0.0.1" });
  const mails: string[] = [];
  const done = (async () => {
    for await (const conn of listener) {
      const say = (line: string) => conn.write(new TextEncoder().encode(line + "\r\n"));
      await say("220 test");
      let text = "";
      let data = false;
      const buffer = new Uint8Array(65536);
      for (let n = await conn.read(buffer); n !== null; n = await conn.read(buffer)) {
        text += new TextDecoder().decode(buffer.subarray(0, n));
        if (data) {
          if (!text.endsWith("\r\n.\r\n")) continue;
          mails.push(text);
          data = false;
          text = "";
          await say("250 ok");
          continue;
        }
        for (; text.includes("\r\n"); text = text.slice(text.indexOf("\r\n") + 2)) {
          const line = text.slice(0, text.indexOf("\r\n"));
          if (line === "DATA") data = true;
          await say(line === "DATA" ? "354 go" : line === "QUIT" ? "221 bye" : "250 ok");
        }
      }
      conn.close();
    }
  })();
  return { port: (listener.addr as Deno.NetAddr).port, mails, close: async () => (listener.close(), await done.catch(() => {})) };
}
const useMail = (admin: TestUser, port: number) =>
  admin.put("/admin/mail", { host: "127.0.0.1", port, security: "none", from: "crm@x.fr", appUrl: "https://crm.x.fr/" });
const queued = () => query<{ recipient: string; subject: string; body: string; attempts: number; last_error: string }>("SELECT * FROM email_queue ORDER BY id");

Deno.test("background work", async (t) => {
  await t.step("emails are sent, and a failure is tried again later", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    const server = mailCatcher();
    await useMail(admin, server.port);
    assertEquals((await admin.post("/admin/mail/test")).status, 200);
    const { invitations } = (await admin.post("/admin/invitations", { invitations: [{ email: "new@x.fr" }] })).body;
    assertEquals(invitations[0].emailed, true);
    await client().post("/auth/forgot-password", { email: "admin@x.fr" });
    await Promise.all([sendQueuedMail(), sendQueuedMail()]);
    assertEquals([server.mails.length, (await queued()).length], [3, 0]);
    assertStringIncludes(server.mails.find((m) => m.includes("To: new@x.fr"))!.replaceAll("=\r\n", ""), "https://crm.x.fr/invitation/");
    await server.close();

    await admin.post("/admin/invitations", { invitations: [{ email: "other@x.fr" }] });
    await sendQueuedMail();
    await sendQueuedMail();
    const [waiting] = await queued();
    assertEquals([waiting.attempts, !!waiting.last_error], [1, true]);
    assertEquals((await admin.get("/system")).body.mail.failing, 1);
    assertEquals((await admin.post("/admin/mail/test")).body.code, "mail_failed");
  });

  await t.step("the morning email goes out once, on weekdays, in the person's language", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    await createUser("idle@x.fr");
    await useMail(admin, 1);
    await query("UPDATE users SET morning_email = TRUE, language = 'fr'");
    await query("UPDATE workspaces SET timezone = 'Europe/Paris'");
    await admin.post("/activities", { type: "call", subject: "Rappeler Zoé", dueDate: "2020-01-01T09:00:00Z" });
    await queueMorningEmails(new Date("2026-06-07T07:00:00Z")); // Sunday
    await queueMorningEmails(new Date("2026-06-08T04:30:00Z")); // Monday, 06:30 in Paris
    assertEquals((await queued()).length, 0);
    await Promise.all([queueMorningEmails(new Date("2026-06-08T05:30:00Z")), queueMorningEmails(new Date("2026-06-08T05:30:00Z"))]);
    await queueMorningEmails(new Date("2026-06-08T06:30:00Z"));
    const mails = await queued();
    assertEquals(mails.map((m) => [m.recipient, m.subject]), [["admin@x.fr", "Votre journée : 1 chose à faire"]]);
    assertStringIncludes(mails[0].body, "En retard (1)\n- Rappeler Zoé");
  });

  await t.step("administrators are reminded about old data once a month; old logs are deleted", async () => {
    await resetDb();
    const admin = await createUser("admin@x.fr", "admin");
    await admin.post("/contacts", { lastName: "Old", email: "old@x.fr" });
    await query("UPDATE contacts SET created_at = NOW() - INTERVAL '4 years'");
    await remindRetention("2026-06");
    await remindRetention("2026-06");
    const inbox = (await admin.get("/notifications")).body;
    assertEquals([inbox.items.length, inbox.items[0].data.count], [1, 1]);
    await query("UPDATE audit_log SET created_at = NOW() - INTERVAL '13 months'");
    await cleanUp("2026-06-08");
    assertEquals((await query("SELECT 1 FROM audit_log")).length, 0);
  });
  await pool.end();
});
