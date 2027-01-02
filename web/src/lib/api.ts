const BASE = import.meta.env.VITE_API_URL ?? "/api";

/** `code` is stable and translated in the locale files. `message` is for developers. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Record<string, unknown>;
  constructor(code: string, message: string, status: number, details: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export type Query = Record<string, string | number | boolean | null | undefined>;

export function apiUrl(path: string, query: Query = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return BASE + path + (text && `?${text}`);
}

let onSessionEnd = () => {};
/** Called when the server says the session is over, so the app can show the sign-in page. */
export function setSessionEndHandler(handler: () => void): void {
  onSessionEnd = handler;
}

async function send<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "include",
      headers: body === undefined || isForm ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network", "No answer from the server", 0);
  }
  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;
  const code = data?.code ?? "server_error";
  if (code === "session_ended" || code === "sign_in_required") onSessionEnd();
  throw new ApiError(code, data?.message ?? response.statusText, response.status, data?.details);
}

export const api = {
  get: <T>(path: string, query?: Query) => send<T>("GET", apiUrl(path, query)),
  post: <T>(path: string, body: unknown = {}) => send<T>("POST", apiUrl(path), body),
  put: <T>(path: string, body: unknown) => send<T>("PUT", apiUrl(path), body),
  patch: <T>(path: string, body: unknown = {}) => send<T>("PATCH", apiUrl(path), body),
  delete: <T>(path: string) => send<T>("DELETE", apiUrl(path)),
};
