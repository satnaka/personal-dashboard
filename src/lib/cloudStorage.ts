import type { DashboardState } from "./dashboardState";

export interface CloudUser {
  username: string;
  displayName: string;
  canManageUsers?: boolean;
}

export interface CloudAuthRequest {
  mode: "verify";
  email: string;
  code: string;
}

export async function requestCloudCode(email: string) {
  const response = await fetch("/api/auth", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "send", email })
  });
  if (!response.ok) throw new Error(await parseError(response));
  if (response.status !== 202) throw new Error("Email sign-in is unavailable.");
}

interface AuthResponse {
  authenticated?: boolean;
  user?: CloudUser | null;
}

export class CloudAuthRequiredError extends Error {
  constructor() {
    super("Cloud session required");
  }
}

async function parseError(response: Response) {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || "Cloud request failed";
  } catch {
    return "Cloud request failed";
  }
}

async function checked(response: Response) {
  if (response.status === 401) {
    throw new CloudAuthRequiredError();
  }
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return response;
}

export async function getCloudSession(): Promise<CloudUser | null> {
  const response = await fetch("/api/auth", {
    credentials: "same-origin",
    cache: "no-store"
  });
  if (!response.ok) {
    return null;
  }
  const body = (await response.json()) as AuthResponse;
  return body.authenticated === true && body.user ? body.user : null;
}

export async function authenticateCloud(
  request: CloudAuthRequest
): Promise<CloudUser> {
  const response = await fetch("/api/auth", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request)
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  const body = (await response.json()) as AuthResponse;
  if (!body.user) {
    throw new Error("Cloud account response is invalid.");
  }
  return body.user;
}

export async function logoutCloud() {
  await checked(
    await fetch("/api/auth", {
      method: "DELETE",
      credentials: "same-origin"
    })
  );
}

export async function loadCloudState(username: string) {
  const response = await checked(
    await fetch("/api/state", {
      credentials: "same-origin",
      headers: { "X-Dashboard-User": username },
      cache: "no-store"
    })
  );
  if (response.status === 204) {
    return { state: null, revision: "new" };
  }
  const revision = response.headers.get("X-Dashboard-Revision");
  if (!revision) throw new Error("Could not check calendar version. Reload to try again.");
  return { state: (await response.json()) as DashboardState, revision };
}

export async function saveCloudState(state: DashboardState, username: string, revision: string) {
  const response = await checked(
    await fetch("/api/state", {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Dashboard-User": username, "X-Dashboard-Revision": revision },
      body: JSON.stringify(state)
    })
  );
  return (await response.json()) as { saved: true; updatedAt: string };
}
