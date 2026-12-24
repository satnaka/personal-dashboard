import {
  clearedSessionCookie, consumeAuthAttempt, createSessionToken, createStoredSession,
  deleteRequestSession, getAuthenticatedUser, hashSessionToken, jsonResponse, publicUser,
  sessionCookie, type DashboardEnv, type FunctionContext
} from "../_shared";

import { sendEmailCode, verifyEmailCode } from "../_appwrite";

const lifetime = 10 * 60_000;
const resendDelay = 60_000;
const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const unavailable = () => jsonResponse({ error: "Email sign-in is not configured yet." }, 503);
const invalid = () => jsonResponse({ error: "Invalid or expired code. Try the latest code or request a new one." }, 401);

function settings(env: DashboardEnv) {
  const { OTP_ACCOUNTS } = env;
  if (!OTP_ACCOUNTS) return null;
  try {
    const accounts = new Map<string, string>();
    for (const [email, username] of Object.entries(JSON.parse(OTP_ACCOUNTS))) {
      const key = email.trim().toLowerCase();
      if (accounts.has(key) || !emailPattern.test(key) || typeof username !== "string" || !username) return null;
      accounts.set(key, username);
    }
    if (accounts.size === 0) return null;
    return accounts;
  } catch {
    return null;
  }
}

type Settings = NonNullable<ReturnType<typeof settings>>;
interface Account { id: number; username: string; display_name: string }

async function lookup(env: DashboardEnv, config: Settings, email: string) {
  const username = config.get(email);
  if (!username) return null;
  return env.DB.prepare("SELECT id, username, display_name FROM users WHERE username = ?1")
    .bind(username).first<Account>();
}

async function issue(env: DashboardEnv, config: Settings, email: string) {
  const user = await lookup(env, config, email);
  if (!user) return;
  const nonce = createSessionToken();
  const now = Date.now();
  const created = await env.DB.prepare(
    `INSERT INTO email_codes (user_id, nonce, sent_at, expires_at)
     VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(user_id) DO UPDATE SET nonce = excluded.nonce, token_id = NULL,
       sent_at = excluded.sent_at, expires_at = excluded.expires_at, attempts = 0
     WHERE email_codes.sent_at <= ?5 RETURNING user_id`
  ).bind(user.id, nonce, now, now + lifetime, now - resendDelay).first();
  if (!created) return;
  const tokenId = await sendEmailCode(email).catch(() => null);
  if (!tokenId) {
    console.error("Appwrite email request failed.");
    return;
  }
  // A delayed response must not replace a more recent challenge.
  await env.DB.prepare(
    "UPDATE email_codes SET token_id = ?1 WHERE user_id = ?2 AND nonce = ?3"
  ).bind(tokenId, user.id, nonce).run();
}

export async function onRequestGet({ request, env }: FunctionContext) {
  const user = await getAuthenticatedUser(request, env);
  return jsonResponse({ authenticated: Boolean(user), user: user ? publicUser(user) : null });
}

export async function onRequestPost(context: FunctionContext) {
  const { request, env } = context;
  const origin = request.headers.get("Origin");
  if ((origin && origin !== new URL(request.url).origin) ||
      request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
    return jsonResponse({ error: "Invalid request" }, 400);
  }
  const body = await request.json().catch(() => null) as {mode?: unknown; email?: unknown; code?: unknown} | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if ((body?.mode !== "send" && body?.mode !== "verify") || email.length > 254 || !emailPattern.test(email)) {
    return jsonResponse({ error: "Enter a valid registered email." }, 400);
  }
  const config = settings(env);
  if (!config) return unavailable();

  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!await consumeAuthAttempt(env, await hashSessionToken(body.mode + ":" + ip))) {
    return jsonResponse({ error: "Too many attempts. Try again in 15 minutes." }, 429, {"Retry-After": "900"});
  }
  if (body.mode === "send") {
    // Do not reveal membership through the HTTP response or mail provider latency.
    context.waitUntil(issue(env, config, email).catch(() => console.error("OTP request failed.")));
    const now = Date.now();
    context.waitUntil(env.DB.prepare("DELETE FROM email_codes WHERE expires_at <= ?1").bind(now).run());
    context.waitUntil(env.DB.prepare("DELETE FROM auth_attempts WHERE window_started <= ?1")
      .bind(now - 15 * 60_000).run());
    return jsonResponse({ accepted: true }, 202);
  }

  if (typeof body.code !== "string" || !/^\d{6}$/.test(body.code)) return invalid();
  const user = await lookup(env, config, email);
  if (!user) return invalid();
  const attempt = await env.DB.prepare(
    `UPDATE email_codes SET attempts = attempts + 1
     WHERE user_id = ?1 AND expires_at > ?2 AND token_id IS NOT NULL AND attempts < 5 RETURNING nonce, token_id`
  ).bind(user.id, Date.now()).first<{nonce: string; token_id: string}>();
  if (!attempt) return invalid();
  try {
    const valid = await verifyEmailCode(email, attempt.token_id, body.code, task => context.waitUntil(task));
    if (!valid) return invalid();
  } catch {
    return jsonResponse({ error: "Unable to verify your code right now. Please try again." }, 503);
  }

  // Only a single request can consume a verified, still-current challenge.
  const consumed = await env.DB.prepare(
    "DELETE FROM email_codes WHERE user_id = ?1 AND nonce = ?2 AND expires_at > ?3 RETURNING user_id"
  ).bind(user.id, attempt.nonce, Date.now()).first();
  if (!consumed) return invalid();
  const token = await createStoredSession(env, user.id);
  return jsonResponse(
    { authenticated: true, user: publicUser({ username: user.username, displayName: user.display_name }) },
    200, { "Set-Cookie": sessionCookie(token) }
  );
}

export async function onRequestDelete({ request, env }: FunctionContext) {
  await deleteRequestSession(request, env);
  return jsonResponse(
    { authenticated: false, user: null }, 200, { "Set-Cookie": clearedSessionCookie() }
  );
}
