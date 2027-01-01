import { assertEquals } from "@std/assert";

const API_DIR = new URL("..", import.meta.url).pathname;

/** Runs the check in its own process, because the config is read once on import. */
async function startsWith(vars: Record<string, string>): Promise<boolean> {
  const { success } = await new Deno.Command(Deno.execPath(), {
    args: [
      "eval",
      'import { assertSafeSecrets } from "./src/config/env.ts"; assertSafeSecrets();',
    ],
    cwd: API_DIR,
    env: { JWT_SECRET: "", ...vars },
    stderr: "null",
  }).output();
  return success;
}

Deno.test("production refuses a missing or published JWT secret", async () => {
  const production = { ENVIRONMENT: "production" };
  assertEquals(await startsWith(production), false);
  assertEquals(
    await startsWith({
      ...production,
      JWT_SECRET: "your-super-secret-jwt-key-change-this-in-production-please",
    }),
    false,
  );
  assertEquals(
    await startsWith({ ...production, JWT_SECRET: "change-me-to-a-long-random-string" }),
    false,
  );
});

Deno.test("production accepts another secret, and development accepts the example", async () => {
  assertEquals(await startsWith({ ENVIRONMENT: "production", JWT_SECRET: "a".repeat(64) }), true);
  assertEquals(
    await startsWith({
      ENVIRONMENT: "development",
      JWT_SECRET: "change-me-to-a-long-random-string",
    }),
    true,
  );
});
