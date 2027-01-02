import nodemailer from "nodemailer";
import { query, type TxQuery } from "../db/client.ts";
import { env } from "../config/env.ts";
import { decrypt, encrypt } from "./crypto.ts";
import { getSystemSetting, setSystemSetting } from "./systemSettings.ts";

export interface MailSettings {
  host: string;
  port: number;
  security: "tls" | "starttls" | "none";
  user?: string;
  from: string;
  appUrl: string;
}
type StoredMail = MailSettings & { password?: string };

async function readStored(): Promise<StoredMail | null> {
  const raw = await getSystemSetting("mail");
  return raw ? JSON.parse(raw) as StoredMail : null;
}

export async function getMailSettings(): Promise<(MailSettings & { hasPassword: boolean }) | null> {
  const stored = await readStored();
  if (!stored) return null;
  const { password, ...settings } = stored;
  return { ...settings, hasPassword: !!password };
}

export async function saveMailSettings(settings: MailSettings & { password?: string }): Promise<void> {
  const previous = await readStored();
  const { password, ...rest } = settings;
  // The saved password only goes to the server and account it was entered for.
  const sameAccount = previous?.host === rest.host && previous?.user === rest.user;
  const stored = password ? await encrypt(password) : sameAccount ? previous?.password : undefined;
  await setSystemSetting("mail", JSON.stringify({ ...rest, password: stored }));
}

/** Where links in emails point. Never taken from a request by someone who isn't signed in. */
export async function appUrl(): Promise<string | null> {
  const url = env.appUrl ?? (await readStored())?.appUrl ?? null;
  return url?.replace(/\/+$/, "") ?? null;
}

export async function sendNow(mail: { to: string; subject: string; text: string }): Promise<void> {
  const settings = await readStored();
  if (!settings) throw new Error("No mail server is set up");
  const password = settings.password ? await decrypt(settings.password) : undefined;
  if (password === null) throw new Error("The mail password can't be read. Enter it again.");
  const transport = nodemailer.createTransport({
    host: settings.host,
    port: settings.port,
    secure: settings.security === "tls",
    requireTLS: settings.security === "starttls",
    ignoreTLS: settings.security === "none",
    auth: settings.user ? { user: settings.user, pass: password ?? "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  try {
    await transport.sendMail({ from: settings.from, ...mail });
  } finally {
    transport.close();
  }
}

/** Returns false when there is no mail server, so the caller can offer a link to copy instead. */
export async function queueMail(
  mail: { to: string; subject: string; text: string },
  run: TxQuery = query,
): Promise<boolean> {
  if (!(await readStored())) return false;
  await run("INSERT INTO email_queue (recipient, subject, body) VALUES ($1, $2, $3)", [
    mail.to,
    mail.subject,
    mail.text,
  ]);
  return true;
}
