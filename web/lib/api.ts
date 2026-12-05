export type ApiUser = { id: string; email: string };
export type ApiSession = { access_token: string; expires_at: number; user: ApiUser };
type ApiSessionResponse = { access_token: string; expires_at: string; user: ApiUser };

const SESSION_KEY = "wax:session";
const CHANGE_EVENT = "wax:authchange";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    body: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export function getApiSession(): ApiSession | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as ApiSession;
    if (
      typeof session.access_token !== "string" ||
      typeof session.expires_at !== "number" ||
      session.expires_at <= Math.floor(Date.now() / 1000) ||
      typeof session.user?.id !== "string" ||
      typeof session.user?.email !== "string"
    ) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return session;
  } catch {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
}

function saveSession(session: ApiSession | null) {
  if (typeof localStorage === "undefined") return;
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function onApiSessionChange(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

const apiUrl = () => process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const base = apiUrl();
  if (!base) throw new ApiError(503, "api_not_configured", "The Wax API is not configured.", null);
  const token = options.token ?? getApiSession()?.access_token;
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
    cache: "no-store",
  });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { message: text };
  }
  if (!response.ok) {
    const data = body as { error?: unknown; message?: unknown } | null;
    const code = typeof data?.error === "string" ? data.error : `http_${response.status}`;
    const message = typeof data?.message === "string" ? data.message : `HTTP ${response.status}`;
    if (response.status === 401 && token && getApiSession()?.access_token === token) saveSession(null);
    throw new ApiError(response.status, code, message, body);
  }
  return body as T;
}

function requireSession() {
  const session = getApiSession();
  if (!session) throw new ApiError(401, "not_signed_in", "Sign in first.", null);
  return session;
}

export async function sendSignInCode(email: string, locale: "fr" | "en") {
  return apiRequest<{ status: "sent" }>("/v1/auth/code", { method: "POST", body: { email, locale } });
}

export async function verifySignInCode(email: string, code: string) {
  return saveAuthenticatedSession(await apiRequest<ApiSessionResponse>("/v1/auth/session", { method: "POST", body: { email, code } }));
}

export async function verifyHandoffCode(email: string, code: string) {
  return saveAuthenticatedSession(await apiRequest<ApiSessionResponse>("/v1/session-handoff/verify", { method: "POST", body: { email, code } }));
}

function saveAuthenticatedSession(response: ApiSessionResponse): ApiSession {
  const expiresAt = Date.parse(response.expires_at);
  if (!Number.isFinite(expiresAt)) throw new ApiError(500, "bad_session_response", "The API returned an invalid session expiry.", response);
  const session: ApiSession = { ...response, expires_at: Math.floor(expiresAt / 1000) };
  saveSession(session);
  return session;
}

export async function createHandoffCode() {
  const session = requireSession();
  return apiRequest<{ email: string; code: string }>("/v1/session-handoff", { method: "POST", token: session.access_token });
}

export async function signOutApi() {
  const session = getApiSession();
  saveSession(null);
  if (session) await apiRequest<void>("/v1/auth/session", { method: "DELETE", token: session.access_token });
}

export async function loadWallet() {
  const session = requireSession();
  return apiRequest<{ wallet_address: string | null }>("/v1/me/wallet", { token: session.access_token });
}

export async function saveWallet(wallet_address: string) {
  const session = requireSession();
  return apiRequest<{ wallet_address: string }>("/v1/me/wallet", {
    method: "PATCH",
    token: session.access_token,
    body: { wallet_address },
  });
}
