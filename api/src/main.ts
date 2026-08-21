import app from "./app.ts";
import { env } from "./config/env.ts";

console.log(`Server running on port ${env.port} (${env.environment})`);
Deno.serve({ port: env.port }, app.fetch);
