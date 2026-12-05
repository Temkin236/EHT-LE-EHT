"use client";

import {
  clearSessionOnly,
  getStoredRefreshToken,
  getStoredToken,
  saveSession,
  type StoredMember,
} from "./storage";

const envApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
const envApiPort = process.env.NEXT_PUBLIC_API_PORT?.trim() || "8000";
export const API_BASE_URL = (envApiUrl || `http://localhost:${envApiPort}`).replace(/\/+$/, "");
export const SESSION_EXPIRED_EVENT = "ehit:session-expired";
export const SESSION_REFRESHED_EVENT = "ehit:session-refreshed";

let refreshInFlight: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  refreshInFlight = (async () => {
    const refreshToken = getStoredRefreshToken();
    if (!refreshToken) {
      return null;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as {
        access_token: string;
        refresh_token?: string | null;
        member: StoredMember;
      };
      saveSession(data.access_token, data.member, data.refresh_token ?? refreshToken);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(SESSION_REFRESHED_EVENT));
      }
      return data.access_token;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export function revokeSessionRemote(): void {
  const token = getStoredToken();
  if (!token) return;
  fetch(`${API_BASE_URL}/auth/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    keepalive: true,
  }).catch(() => {});
}

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;
  isServerError: boolean;
  isAuthError: boolean;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.isNetworkError = status === 0;
    this.isServerError = status >= 500;
    this.isAuthError = status === 401;
  }
}

export function getErrorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again."
): string {
  if (err instanceof ApiError) return err.message || fallback;
  if (err instanceof Error) return err.message || fallback;
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

function extractDetailMessage(rawBody: string, status: number): string {
  if (rawBody) {
    try {
      const parsed = JSON.parse(rawBody) as { detail?: unknown; message?: unknown };
      if (typeof parsed.detail === "string" && parsed.detail.trim()) {
        return parsed.detail.trim();
      }
      if (Array.isArray(parsed.detail) && parsed.detail.length > 0) {
        const msgs = parsed.detail
          .map((item) => {
            if (typeof item === "string") return item;
            if (item && typeof item === "object" && "msg" in item && typeof item.msg === "string") {
              return item.msg;
            }
            return null;
          })
          .filter((msg): msg is string => Boolean(msg));
        if (msgs.length > 0) return msgs.join(" ");
      }
      if (typeof parsed.message === "string" && parsed.message.trim()) {
        return parsed.message.trim();
      }
    } catch {
      // Non-JSON error body (e.g., plain text 500 or proxy HTML); fall through to friendly status text.
    }
  }

  if (status === 401) return "Your session has expired. Please sign in or verify again.";
  if (status === 403) return "You do not have permission to view or change this.";
  if (status === 404) return "The requested item could not be found.";
  if (status === 429) return "Too many requests right now. Please wait a moment and try again.";
  if (status >= 500) return `The server hit an unexpected problem (${status}). Please try again in a moment.`;
  return `Request failed (${status}).`;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  const { auth = false, headers, ...rest } = options;
  const reqHeaders = new Headers(headers || {});
  if (!reqHeaders.has("Content-Type") && rest.body && !(rest.body instanceof FormData)) {
    reqHeaders.set("Content-Type", "application/json");
  }
  if (auth) {
    const token = getStoredToken();
    if (token) {
      reqHeaders.set("Authorization", `Bearer ${token}`);
    }
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: reqHeaders,
    });
  } catch {
    throw new ApiError(
      0,
      "Cannot reach the server right now. Check your connection or make sure the API is running, then try again."
    );
  }

  if (auth && res.status === 401 && !path.startsWith("/auth/refresh")) {
    const renewedToken = await refreshAccessToken();
    if (renewedToken) {
      reqHeaders.set("Authorization", `Bearer ${renewedToken}`);
      try {
        res = await fetch(`${API_BASE_URL}${path}`, {
          ...rest,
          headers: reqHeaders,
        });
      } catch {
        throw new ApiError(
          0,
          "Cannot reach the server right now. Check your connection or make sure the API is running, then try again."
        );
      }
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const rawBody = await res.text().catch(() => "");
  if (!res.ok) {
    const message = extractDetailMessage(rawBody, res.status);
    if (auth && res.status === 401 && typeof window !== "undefined") {
      clearSessionOnly();
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT, { detail: message }));
    }
    throw new ApiError(res.status, message);
  }

  if (!rawBody) {
    return undefined as T;
  }
  try {
    return JSON.parse(rawBody) as T;
  } catch {
    throw new ApiError(res.status, "Received an unexpected response from the server. Please try again.");
  }
}
