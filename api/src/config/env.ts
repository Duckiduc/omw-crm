function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// Values this repository has published as examples. Anyone can read them, so a
// production install using one could have its sign-in cookies forged.
const PUBLISHED_JWT_SECRETS = [
  "your-super-secret-jwt-key-change-this-in-production-please",
  "change-me-to-a-long-random-string",
];

/** Throws in production when a secret is missing or is a published example. */
export function assertSafeSecrets(): void {
  if (!env.isProduction) return;
  if (PUBLISHED_JWT_SECRETS.includes(env.jwtSecret)) {
    throw new Error(
      "JWT_SECRET is a published example value. Set a long random one (./init-env.sh creates it).",
    );
  }
  if (env.setupCode === null) {
    console.warn("SETUP_CODE is not set: whoever opens the app first can create the administrator.");
  }
}

export const env = {
  port: Number(Deno.env.get("PORT") ?? "3002"),
  environment: Deno.env.get("ENVIRONMENT") ?? "development",
  isProduction: (Deno.env.get("ENVIRONMENT") ?? "development") === "production",

  dbHost: Deno.env.get("DB_HOST") ?? "localhost",
  dbPort: Number(Deno.env.get("DB_PORT") ?? "5432"),
  dbName: Deno.env.get("DB_NAME") ?? "omw_crm",
  dbUser: Deno.env.get("DB_USER") ?? "postgres",
  dbPassword: Deno.env.get("DB_PASSWORD") ?? "",
  dbPoolSize: Number(Deno.env.get("DB_POOL_SIZE") ?? "20"),

  get jwtSecret(): string {
    return required("JWT_SECRET");
  },
  jwtExpiresIn: Deno.env.get("JWT_EXPIRES_IN") ?? "7d",

  /** Asked for on the setup page, so a stranger can't claim a new server first. */
  setupCode: Deno.env.get("SETUP_CODE") || null,
  /** Public address of the app, used for links in emails. Otherwise learned from the administrator's browser. */
  appUrl: Deno.env.get("APP_URL") || null,
  /** Set to true behind a reverse proxy, so request limits see the visitor's address instead of the proxy's. */
  trustProxy: Deno.env.get("TRUST_PROXY") === "true",
  uploadsDir: Deno.env.get("UPLOADS_DIR") ?? new URL("../../uploads", import.meta.url).pathname,
  backupsDir: Deno.env.get("BACKUPS_DIR") ?? new URL("../../backups", import.meta.url).pathname,
};
