import { normalizeEmail, type AccessEntry, type AccessPage, type NewUser } from "../src/lib/userAccess";
import type { DashboardEnv } from "./_shared";

export const ownerUsername = "wmanwar";
export const emailPattern = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
export type Settings = Map<string, string>;
interface Account { id: number; username: string; display_name: string }

export function settings({ OTP_ACCOUNTS }: DashboardEnv): Settings | null {
  if (!OTP_ACCOUNTS) return null;
  try {
    const accounts: Settings = new Map();
    for (const [email, username] of Object.entries(JSON.parse(OTP_ACCOUNTS))) {
      const key = normalizeEmail(email);
      if (accounts.has(key) || !emailPattern.test(key) || typeof username !== "string" || !username) return null;
      accounts.set(key, username);
    }
    return accounts.size ? accounts : null;
  } catch {
    return null;
  }
}

export function lookup(env: DashboardEnv, config: Settings, email: string) {
  const username = config.get(email);
  const columns = "SELECT id, username, display_name FROM users WHERE ";
  if (username) return env.DB.prepare(columns + "username = ?1").bind(username).first<Account>();
  return env.DB.prepare(columns + "login_email = ?1 AND username <> ?2")
    .bind(email, ownerUsername).first<Account>();
}

export async function createMember(env: DashboardEnv, config: Settings, { name, email }: NewUser) {
  if (config.has(email)) return false;
  // No client-supplied username or role. A concurrent retry cannot rebind an account.
  const username = "user_" + crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  const result = await env.DB.prepare(
    `INSERT INTO users (username, display_name, login_email, retired_password_salt, retired_password_hash, created_at)
     VALUES (?1, ?2, ?3, '!', '!', ?4)
     ON CONFLICT(login_email) DO NOTHING RETURNING id`
  ).bind(username, name, email, new Date().toISOString()).first();
  return !!result;
}

const pageSize = 20;

export async function listMembers(env: DashboardEnv, config: Settings, page: number): Promise<AccessPage> {
  const legacy = new Map([...config].map(([email, username]) => [username.toLowerCase(), email]));
  // Only include accounts that can actually request a code, not retired logins.
  const { results } = await env.DB.prepare(
    `SELECT username, display_name, login_email FROM users
     WHERE login_email IS NOT NULL OR username IN (SELECT value FROM json_each(?1))
     ORDER BY id DESC LIMIT ?2 OFFSET ?3`
  ).bind(JSON.stringify([...legacy.keys()]), pageSize + 1, pageSize * page)
    .all<{ username: string; display_name: string; login_email: string | null }>();
  const users = results.slice(0, pageSize).map((row): AccessEntry => {
    const email = row.login_email ?? legacy.get(row.username.toLowerCase())!;
    const [local, domain] = email.split("@");
    return {
      name: row.display_name,
      maskedEmail: local.slice(0, 1) + "•••" + (local.length > 3 ? local.slice(-1) : "") + "@" + domain,
      owner: row.username === ownerUsername
    };
  });
  return { users, hasMore: results.length > pageSize };
}
