import app from "../../src/app.ts";
import { query, withTransaction } from "../../src/db/client.ts";
import { createWorkspace } from "../../src/db/seedDefaults.ts";
import type { Role } from "../../src/types/db.ts";
import { COOKIE_NAME } from "../../src/utils/authCookie.ts";
import { signToken } from "../../src/utils/jwt.ts";
import { hashPassword } from "../../src/utils/password.ts";

export const PASSWORD = "correct horse battery";

/** The shape of every answer. Loose on purpose: each test checks what it cares about. */
// deno-lint-ignore no-explicit-any
export type Answer = { status: number; body: any; headers: Headers };

export function client(cookie = "") {
  async function send(method: string, path: string, body?: unknown): Promise<Answer> {
    const isForm = body instanceof FormData;
    const res = await app.request(`/api${path}`, {
      method,
      headers: { ...(cookie && { Cookie: cookie }), ...(body !== undefined && !isForm && { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
    const isJson = res.headers.get("content-type")?.includes("json");
    return { status: res.status, body: isJson ? await res.json() : await res.bytes(), headers: res.headers };
  }
  return {
    get: (path: string) => send("GET", path),
    post: (path: string, body: unknown = {}) => send("POST", path, body),
    put: (path: string, body: unknown) => send("PUT", path, body),
    patch: (path: string, body: unknown = {}) => send("PATCH", path, body),
    delete: (path: string) => send("DELETE", path),
  };
}
export type TestUser = ReturnType<typeof client> & { cookie: string; userId: number; email: string };

export async function team(name: string): Promise<number> {
  const [workspace] = await query<{ id: number }>("SELECT id FROM workspaces LIMIT 1");
  const [row] = await query<{ id: number }>("INSERT INTO teams (workspace_id, name) VALUES ($1, $2) RETURNING id", [
    workspace.id,
    name,
  ]);
  return row.id;
}

/** Adds someone directly, already signed in. The first one also creates the workspace, in English with personal mode on. */
export async function createUser(email: string, role: Role = "member", teamId: number | null = null): Promise<TestUser> {
  const password = await hashPassword(PASSWORD);
  const userId = await withTransaction(async (tx) => {
    const [existing] = await tx<{ id: number }>("SELECT id FROM workspaces LIMIT 1");
    const workspaceId = existing?.id ?? await createWorkspace(tx, "Test", "en");
    if (!existing) await tx("UPDATE workspaces SET personal_mode = TRUE, company_lookup = FALSE");
    const [user] = await tx<{ id: number }>(
      "INSERT INTO users (email, password, first_name, last_name) VALUES ($1, $2, $3, 'Test') RETURNING id",
      [email, password, email.split("@")[0]],
    );
    await tx("INSERT INTO workspace_members (user_id, workspace_id, role, team_id) VALUES ($1, $2, $3, $4)", [
      user.id,
      workspaceId,
      role,
      teamId,
    ]);
    return user.id;
  });
  const cookie = `${COOKIE_NAME}=${await signToken({ userId, sessionVersion: 1, purpose: "session" })}`;
  return { ...client(cookie), cookie, userId, email };
}
