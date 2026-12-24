import { getAuthenticatedUser, jsonResponse, type FunctionContext } from "../_shared";
import {
  lastMonth, offsetMonth, validEntry, validIdentity, validMonth, type Change
} from "../../src/lib/expenses";

const invalid = () => jsonResponse({ error: "Check your transaction details." }, 400);
const conflict = () => jsonResponse({ error: "This record changed. Close and refresh Expenses before trying again." }, 409);

export async function onRequest({ request, env }: FunctionContext) {
  const user = await getAuthenticatedUser(request, env);
  if (!user) return jsonResponse({ error: "Sign in again to view expenses." }, 401);
  // Prevent a stale tab from posting to another account after sign-out/sign-in.
  if (user.username !== request.headers.get("X-Dashboard-User")) {
    return jsonResponse({ error: "Your account changed. Reload the dashboard." }, 409);
  }
  const db = env.DB;
  if (request.method === "GET") {
    const month = new URL(request.url).searchParams.get("month");
    if (!validMonth(month)) return invalid();
    // Include adjacent months for outside dates in month and week views.
    const [rows, preference] = await Promise.all([
      db.prepare(
        "SELECT payload FROM expense_entries WHERE user_id = ?1 AND last_month >= ?2 AND first_month <= ?3 ORDER BY rowid DESC"
      ).bind(user.id, offsetMonth(month, -1), offsetMonth(month, 1)).all<{ payload: string }>(),
      db.prepare("SELECT show_calendar FROM expense_preferences WHERE user_id = ?1")
        .bind(user.id).first<{ show_calendar: number }>()
    ]);
    const entries = rows.results.map(row => JSON.parse(row.payload));
    if (!entries.every(validEntry)) return jsonResponse({ error: "Unable to read stored transactions." }, 500);
    return jsonResponse({ entries, visible: preference?.show_calendar !== 0 });
  }
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return jsonResponse({ error: "Invalid origin" }, 403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return invalid();
  if (Number(request.headers.get("Content-Length")) > 8192) return invalid();
  const body = await request.text();
  if (new TextEncoder().encode(body).length > 8192) return invalid();
  let change: Change;
  try { change = JSON.parse(body); } catch { return invalid(); }

  if (change?.action === "visibility" && typeof change.visible === "boolean") {
    await db.prepare(
      "INSERT INTO expense_preferences(user_id, show_calendar) VALUES (?1, ?2) " +
      "ON CONFLICT(user_id) DO UPDATE SET show_calendar = excluded.show_calendar"
    ).bind(user.id, Number(change.visible)).run();
    return jsonResponse({ visible: change.visible });
  }
  if (change?.action === "remove" && validIdentity(change.id, change.revision)) {
    const removed = await db.prepare(
      "DELETE FROM expense_entries WHERE user_id = ?1 AND id = ?2 AND revision = ?3 RETURNING id"
    ).bind(user.id, change.id, change.revision).first();
    return removed ? jsonResponse({ removed: change.id }) : conflict();
  }
  if (change?.action !== "save" || !validEntry(change.entry)) return invalid();
  const entry = change.entry;
  const next = { ...entry, revision: entry.revision + 1 };
  const sql = entry.revision === 0
    ? "INSERT INTO expense_entries(user_id, id, first_month, last_month, payload, revision) " +
      "VALUES (?1, ?2, ?3, ?4, ?5, ?6 + 1) ON CONFLICT(user_id, id) DO NOTHING RETURNING id"
    : "UPDATE expense_entries SET first_month = ?3, last_month = ?4, payload = ?5, revision = ?6 + 1 " +
      "WHERE user_id = ?1 AND id = ?2 AND revision = ?6 RETURNING id";
  const saved = await db.prepare(sql).bind(user.id, entry.id, entry.date.slice(0, 7),
    lastMonth(entry), JSON.stringify(next), entry.revision).first();
  return saved ? jsonResponse({ entry: next }) : conflict();
}
