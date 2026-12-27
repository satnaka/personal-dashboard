export interface NewUser {
  name: string;
  email: string;
}

export interface AccessEntry {
  name: string;
  maskedEmail: string;
  owner: boolean;
}

export interface AccessPage {
  users: AccessEntry[];
  hasMore: boolean;
}

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function validName(name: string) {
  return name.length <= 80 && /[\p{L}\p{N}]/u.test(name) && !/[\p{Cc}\p{Cs}<>\u202a-\u202e\u2066-\u2069]/u.test(name);
}

export function validLoginEmail(email: string) {
  if (email.length > 254) return false;
  const [local, domain, ...extra] = email.split("@");
  if (!local || local.length > 64 || !domain || extra.length) return false;
  const labels = domain.split(".");
  return local.split(".").every(part => /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i.test(part)) &&
    labels.length > 1 && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

export class AccessError extends Error {
  constructor(message: string, readonly field?: keyof NewUser, readonly status?: number) {
    super(message);
  }
}

async function requestAccess(path: string, init: RequestInit) {
  const response = await fetch("/api/admin/users" + path, {
    ...init, credentials: "same-origin", cache: "no-store"
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) {
    throw new AccessError(body?.error || "User access is unavailable. Try again.", body?.field, response.status);
  }
  return body;
}

export async function getMembers(page: number, signal: AbortSignal): Promise<AccessPage> {
  const body = await requestAccess("?page=" + page, { signal });
  if (!Array.isArray(body.users)) throw new AccessError("Could not load users.");
  return body;
}

export async function addMember(user: NewUser) {
  const body = await requestAccess("", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(user)
  });
  if (body.created !== true) throw new AccessError("Could not confirm access. Check the user list.");
}
