import { ownerUsername } from "./_accounts";

export interface PreparedStatement {
  bind(...values: Array<string | number | null>): PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface DashboardDatabase {
  prepare(query: string): PreparedStatement;
}

export interface DashboardEnv {
  DB: DashboardDatabase;
  OTP_ACCOUNTS?: string;
}

export interface FunctionContext {
  request: Request;
  env: DashboardEnv;
  waitUntil(promise: Promise<unknown>): void;
}

export interface AuthenticatedUser {
  id: number;
  username: string;
  displayName: string;
  tokenHash: string;
}

const COOKIE_NAME = "personal_dashboard_session";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();

export const privateHeaders = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY"
};

export function jsonResponse(value: unknown, status = 200, headers?: HeadersInit) {
  return Response.json(value, {
    status,
    headers: {
      ...privateHeaders,
      ...headers
    }
  });
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function digest(value: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

export function createSessionToken() {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashSessionToken(token: string) {
  return bytesToBase64Url(await digest(token));
}

function readCookie(request: Request, name: string) {
  const cookies = request.headers.get("Cookie") ?? "";
  for (const cookie of cookies.split(";")) {
    const [key, ...value] = cookie.trim().split("=");
    if (key === name) {
      return value.join("=");
    }
  }
  return null;
}

export async function getAuthenticatedUser(
  request: Request,
  env: DashboardEnv
): Promise<AuthenticatedUser | null> {
  const token = readCookie(request, COOKIE_NAME);
  if (!token || token.length > 128) {
    return null;
  }

  const tokenHash = await hashSessionToken(token);
  const row = await env.DB.prepare(
    `SELECT users.id, users.username, users.display_name, otp_sessions.token_hash
     FROM otp_sessions
     INNER JOIN users ON users.id = otp_sessions.user_id
     WHERE otp_sessions.token_hash = ?1 AND otp_sessions.expires_at > ?2`
  )
    .bind(tokenHash, Date.now())
    .first<{
      id: number;
      username: string;
      display_name: string;
      token_hash: string;
    }>();

  if (!row) {
    return null;
  }
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    tokenHash: row.token_hash
  };
}

export async function createStoredSession(env: DashboardEnv, userId: number) {
  const token = createSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  await env.DB.prepare("DELETE FROM otp_sessions WHERE expires_at <= ?1").bind(now).run();
  await env.DB.prepare(
    `INSERT INTO otp_sessions (token_hash, user_id, expires_at, created_at)
     VALUES (?1, ?2, ?3, ?4)`
  )
    .bind(tokenHash, userId, now + SESSION_SECONDS * 1000, now)
    .run();
  return token;
}

export async function deleteRequestSession(request: Request, env: DashboardEnv) {
  const token = readCookie(request, COOKIE_NAME);
  if (!token || token.length > 128) {
    return;
  }
  await env.DB.prepare("DELETE FROM otp_sessions WHERE token_hash = ?1")
    .bind(await hashSessionToken(token))
    .run();
}

export function sessionCookie(token: string) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`;
}

export function clearedSessionCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export async function consumeAuthAttempt(
  env: DashboardEnv,
  key: string,
  now = Date.now()
) {
  const windowMilliseconds = 15 * 60 * 1000;
  await env.DB.prepare(
    `INSERT INTO auth_attempts (key, attempts, window_started)
     VALUES (?1, 1, ?2)
     ON CONFLICT(key) DO UPDATE SET
       attempts = CASE
         WHEN auth_attempts.window_started <= ?3 THEN 1
         ELSE auth_attempts.attempts + 1
       END,
       window_started = CASE
         WHEN auth_attempts.window_started <= ?3 THEN ?2
         ELSE auth_attempts.window_started
       END`
  )
    .bind(key, now, now - windowMilliseconds)
    .run();
  const row = await env.DB.prepare(
    "SELECT attempts FROM auth_attempts WHERE key = ?1"
  )
    .bind(key)
    .first<{ attempts: number }>();
  return (row?.attempts ?? 1) <= 10;
}

export function publicUser(user: Pick<AuthenticatedUser, "username" | "displayName">) {
  return {
    username: user.username,
    displayName: user.displayName,
    ...(user.username === ownerUsername ? { canManageUsers: true } : {})
  };
}

export function isDashboardPayload(value: unknown) {
  if (!value || typeof value !== "object") {
    return false;
  }
  const state = value as {
    version?: unknown;
    theme?: unknown;
    shifts?: unknown;
    salary?: unknown;
  };
  if (
    state.version !== 1 ||
    (state.theme !== "light" && state.theme !== "dark") ||
    !Array.isArray(state.shifts) ||
    state.shifts.length > 5000 ||
    !state.salary ||
    typeof state.salary !== "object"
  ) {
    return false;
  }

  const salary = state.salary as Record<string, unknown>;
  if (
    !Number.isFinite(Number(salary.totalSalary)) ||
    !Number.isFinite(Number(salary.basicSalary))
  ) {
    return false;
  }

  return state.shifts.every((entry) => {
    if (!entry || typeof entry !== "object") {
      return false;
    }
    const shift = entry as Record<string, unknown>;
    return (
      typeof shift.id === "string" &&
      shift.id.length <= 160 &&
      typeof shift.date === "string" &&
      shift.date.length <= 10 &&
      typeof shift.type === "string" &&
      typeof shift.startTime === "string" &&
      typeof shift.endTime === "string" &&
      (typeof shift.notes === "string" || shift.notes === undefined)
    );
  });
}
