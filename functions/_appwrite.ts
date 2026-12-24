// Public identifiers for this dashboard, not admin credentials. Keep the provider
// origin fixed: the temporary Appwrite session never leaves these requests.
const endpoint = "https://fra.cloud.appwrite.io/v1/account";
const project = "6b2ba73e001bc0da7e42";
const origin = "https://personal-duty-dashboard.pages.dev";

function accountRequest(path: string, method: string, body?: object, cookie?: string) {
  return fetch(endpoint + path, {
    method,
    headers: {
      "X-Appwrite-Project": project,
      Origin: origin,
      ...(body && { "Content-Type": "application/json" }),
      ...(cookie && { Cookie: cookie })
    },
    body: body && JSON.stringify(body),
    // Our Pages runtime rejects "error" before sending. Let the response.ok
    // checks below reject redirects without forwarding the OTP or cookie.
    redirect: "manual",
    signal: AbortSignal.timeout(10_000)
  });
}

export async function sendEmailCode(email: string) {
  const response = await accountRequest("/tokens/email", "POST", { userId: "unique()", email });
  if (!response.ok) throw new Error("Appwrite refused email delivery");
  const token = await response.json() as { $id?: string };
  if (typeof token.$id !== "string" || !token.$id) throw new Error("Missing Appwrite token ID");
  return token.$id;
}

function sessionCookie(headers: Headers) {
  // A guest REST client receives Set-Cookie, not a privileged session secret.
  const workerHeaders = headers as Headers & { getAll?(name: string): string[] };
  const cookies = workerHeaders.getAll?.("Set-Cookie") ?? headers.getSetCookie();
  const name = "a_session_" + project + "=";
  return cookies.find(value => value.startsWith(name))?.split(";")[0];
}

export async function verifyEmailCode(
  email: string, tokenId: string, code: string, waitUntil: (task: Promise<unknown>) => void
) {
  const response = await accountRequest("/sessions/token", "POST", { tokenId, secret: code });
  if ([400, 401, 403, 404].includes(response.status)) return false;
  if (!response.ok) throw new Error("Appwrite verification unavailable");
  const cookie = sessionCookie(response.headers);
  if (!cookie) throw new Error("Appwrite did not return a session");

  try {
    const session = await response.json() as { userId?: string };
    const account = await accountRequest("", "GET", undefined, cookie);
    if (!account.ok) throw new Error("Appwrite account unavailable");
    const user = await account.json() as {
      $id?: string; email?: string; emailVerification?: boolean; status?: boolean;
    };
    return Boolean(session.userId) && session.userId === user.$id &&
      user.status === true && user.emailVerification === true &&
      user.email?.trim().toLowerCase() === email;
  } finally {
    // The browser only receives our existing HttpOnly dashboard session.
    waitUntil(accountRequest("/sessions/current", "DELETE", undefined, cookie)
      .then(result => { if (!result.ok) console.error("Temporary session cleanup failed."); })
      .catch(() => console.error("Temporary session cleanup failed.")));
  }
}
