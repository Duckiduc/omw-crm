import { API_URL } from "@/config/environment";

export interface ApiResponse<T> {
  data?: T;
  error?: string;
  status: number;
}

export async function request<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<ApiResponse<T>> {
  const url = `${API_URL}${endpoint}`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };

  try {
    const response = await fetch(url, { ...options, headers, credentials: "include" });
    const data = await response.json().catch(() => undefined);

    if (!response.ok) {
      return { error: data?.message ?? `HTTP error! status: ${response.status}`, status: response.status };
    }
    return { data, status: response.status };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Network error",
      status: 0,
    };
  }
}
