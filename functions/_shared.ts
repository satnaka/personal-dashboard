export interface PreparedStatement {
  bind(...values: Array<string | number | null>): PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

export interface DashboardDatabase {
  prepare(query: string): PreparedStatement;
}

export interface DashboardEnv {
  DB: DashboardDatabase;
}

export interface FunctionContext {
  request: Request;
  env: DashboardEnv;
}

export interface AuthenticatedUser {
  id: number;
  username: string;
  displayName: string;
  tokenHash: string;
}

const COOKIE_NAME = "personal_dashboard_session";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const PASSWORD_ITERATIONS = 210_000;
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

function base64UrlToBytes(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function digest(value: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

function equalBytes(left: Uint8Array, right: Uint8Array) {
  let difference = left.length === right.length ? 0 : 1;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

export async function secureEqual(left: string, right: string) {
  const [leftDigest, rightDigest] = await Promise.all([digest(left), digest(right)]);
  return equalBytes(leftDigest, rightDigest);
}

export async function hashPassword(password: string, salt?: string) {
  const saltBytes = salt ? base64UrlToBytes(salt) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derived = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: saltBytes,
        iterations: PASSWORD_ITERATIONS
      },
      key,
      256
    )
  );
  return {
    salt: bytesToBase64Url(saltBytes),
    hash: bytesToBase64Url(derived)
  };
}

export async function verifyPassword(password: string, salt: string, expectedHash: string) {
  try {
    const actual = await hashPassword(password, salt);
    return equalBytes(base64UrlToBytes(actual.hash), base64UrlToBytes(expectedHash));
  } catch {
    return false;
  }
}

export function normalizeUsername(value: string) {
  return value.trim().toLowerCase();
}

export function isValidUsername(value: string) {
  return /^[a-z0-9][a-z0-9._-]{2,39}$/.test(value);
}

export function isValidDisplayName(value: string) {
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= 60;
}

export function isValidPassword(value: string) {
  return value.length >= 10 && value.length <= 128;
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
      return decodeURIComponent(value.join("="));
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
    `SELECT users.id, users.username, users.display_name, sessions.token_hash
     FROM sessions
     INNER JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ?1 AND sessions.expires_at > ?2`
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
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?1").bind(now).run();
  await env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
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
  await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1")
    .bind(await hashSessionToken(token))
    .run();
}

export function sessionCookie(token: string) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_SECONDS}`;
}

export function clearedSessionCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export async function authAttemptKey(request: Request, username: string) {
  const clientAddress = request.headers.get("CF-Connecting-IP") ?? "local";
  return hashSessionToken(`${clientAddress}:${username || "registration"}`);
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

export async function clearAuthAttempts(env: DashboardEnv, key: string) {
  await env.DB.prepare("DELETE FROM auth_attempts WHERE key = ?1").bind(key).run();
}

export function publicUser(user: Pick<AuthenticatedUser, "username" | "displayName">) {
  return {
    username: user.username,
    displayName: user.displayName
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
