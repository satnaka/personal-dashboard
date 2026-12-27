import {
  getAuthenticatedUser,
  isDashboardPayload,
  jsonResponse,
  privateHeaders,
  type AuthenticatedUser,
  type FunctionContext
} from "../_shared";

const MAX_PAYLOAD_BYTES = 900_000;

async function requireSession(context: FunctionContext) {
  const user = await getAuthenticatedUser(context.request, context.env);
  if (!user) {
    return {
      user: null,
      response: jsonResponse({ error: "Cloud session required" }, 401)
    };
  }
  return { user, response: null };
}

export async function onRequestGet(context: FunctionContext) {
  const session = await requireSession(context);
  if (session.response) {
    return session.response;
  }

  if (context.request.headers.get("X-Dashboard-User") &&
      context.request.headers.get("X-Dashboard-User") !== session.user?.username) {
    return jsonResponse({ error: "Account changed. Reload your dashboard." }, 409);
  }
  const row = await context.env.DB.prepare(
    "SELECT payload, updated_at FROM dashboard_state WHERE user_id = ?1"
  )
    .bind((session.user as AuthenticatedUser).id)
    .first<{ payload: string; updated_at: string }>();

  if (!row) {
    return new Response(null, { status: 204, headers: privateHeaders });
  }

  try {
    const payload = JSON.parse(row.payload) as unknown;
    if (!isDashboardPayload(payload)) {
      throw new Error("Invalid stored payload");
    }
    return jsonResponse(payload, 200, { "X-Dashboard-Revision": row.updated_at });
  } catch {
    return jsonResponse({ error: "Stored dashboard data is invalid" }, 500);
  }
}

export async function onRequestPut(context: FunctionContext) {
  const session = await requireSession(context);
  if (session.response) {
    return session.response;
  }

  const declaredLength = Number(context.request.headers.get("Content-Length") ?? 0);
  if (declaredLength > MAX_PAYLOAD_BYTES) {
    return jsonResponse({ error: "Dashboard data is too large" }, 413);
  }

  const rawBody = await context.request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_PAYLOAD_BYTES) {
    return jsonResponse({ error: "Dashboard data is too large" }, 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    return jsonResponse({ error: "Invalid dashboard data" }, 400);
  }
  if (!isDashboardPayload(payload)) {
    return jsonResponse({ error: "Invalid dashboard data" }, 400);
  }

  // A stale tab must not undo a newer edit, even if the other device is offline now.
  const revision = context.request.headers.get("X-Dashboard-Revision");
  const user = session.user as AuthenticatedUser;
  if (!revision || context.request.headers.get("X-Dashboard-User") !== user.username) {
    return jsonResponse({ error: "Reload before saving this calendar." }, 409);
  }
  const updatedAt = new Date(Math.max(Date.now(), (Date.parse(revision) || 0) + 1)).toISOString();
  const values = [user.id, JSON.stringify(payload), updatedAt];
  const result = revision === "new"
    ? await context.env.DB.prepare(
        "INSERT INTO dashboard_state (user_id,payload,updated_at) VALUES (?1,?2,?3) ON CONFLICT DO NOTHING RETURNING user_id"
      ).bind(...values).first()
    : await context.env.DB.prepare(
        "UPDATE dashboard_state SET payload=?2,updated_at=?3 WHERE user_id=?1 AND updated_at=?4 RETURNING user_id"
      ).bind(...values, revision).first();
  if (!result) return jsonResponse({ error: "The calendar changed elsewhere. Reload before saving." }, 409);

  return jsonResponse({ saved: true, updatedAt });
}
