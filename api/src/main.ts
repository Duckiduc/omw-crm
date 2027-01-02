import app from "./app.ts";
import { assertSafeSecrets, env } from "./config/env.ts";
import { startJobs } from "./jobs/scheduler.ts";

assertSafeSecrets();
startJobs();

console.log(`Server running on port ${env.port} (${env.environment})`);
Deno.serve({ port: env.port }, app.fetch);
