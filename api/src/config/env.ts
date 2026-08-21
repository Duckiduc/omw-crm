function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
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
