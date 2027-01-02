import config from "../../deno.json" with { type: "json" };

export const VERSION: string = config.version;
const RELEASES = "https://api.github.com/repos/duckiduc/omw-crm/releases/latest";
const DAY_MS = 24 * 60 * 60 * 1000;

let cached: { version: string | null; at: number } | null = null;

/** The newest published version, asked at most once a day. Sends nothing about this installation. */
export async function latestVersion(): Promise<string | null> {
  if (cached && cached.at > Date.now() - DAY_MS) return cached.version;
  let version: string | null = null;
  try {
    const response = await fetch(RELEASES, {
      signal: AbortSignal.timeout(3000),
      headers: { Accept: "application/vnd.github+json", "User-Agent": "omw-crm" },
    });
    const body = await response.json() as { tag_name?: string };
    version = body.tag_name?.replace(/^v/, "") ?? null;
  } catch {
    // Offline servers work just as well.
  }
  cached = { version, at: Date.now() };
  return version;
}
