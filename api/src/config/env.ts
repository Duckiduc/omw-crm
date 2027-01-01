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
const PUBLISHED_ADMIN_PASSWORDS = ["change-me-before-first-run"];

/** Throws in production when a secret is missing or is a published example. */
export function assertSafeSecrets(): void {
  if (!env.isProduction) return;
  if (PUBLISHED_JWT_SECRETS.includes(env.jwtSecret)) {
    throw new Error(
      "JWT_SECRET is a published example value. Set a long random one (./init-env.sh creates it).",
    );
  }
}

export function isPublishedAdminPassword(password: string): boolean {
  return PUBLISHED_ADMIN_PASSWORDS.includes(password);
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

  get jwtSecret(): string {
    return required("JWT_SECRET");
  },
  jwtExpiresIn: Deno.env.get("JWT_EXPIRES_IN") ?? "7d",

  adminBootstrapPassword: Deno.env.get("ADMIN_BOOTSTRAP_PASSWORD"),
};
