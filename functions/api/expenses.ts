import { getAuthenticatedUser, jsonResponse, type FunctionContext } from "../_shared";
import { validSettings, type InvestmentSettings } from "../../src/lib/investment";
import {
  lastMonth, offsetMonth, validEntry, validFunding, validIdentity, validMonth, validView, type AccountView,
  type Balances, type Change, type Funding, type Transaction
} from "../../src/lib/expenses";

// Compress closed periods into three carry amounts. No notes or merchant data
// from old transactions need to cross the network to show a current balance.
const archiveSQL = `
  WITH closed AS (
    SELECT json_extract(payload, '$.currency') AS currency,
           CASE WHEN json_extract(payload, '$.kind') = 'credit'
                THEN json_extract(payload, '$.amount') ELSE -json_extract(payload, '$.amount') END AS signed_amount,
           CASE WHEN json_extract(payload, '$.kind') = 'transfer'
                THEN json_extract(payload, '$.fee') ELSE 0 END AS fee,
           CASE WHEN json_extract(payload, '$.kind') = 'transfer'
                THEN json_extract(payload, '$.destination') END AS destination,
           json_extract(payload, '$.received') AS received,
           1 + 12 * (substr(last_month,1,4) - substr(first_month,1,4))
             + substr(last_month,6,2) - substr(first_month,6,2) AS months
    FROM expense_entries WHERE user_id = ?1 AND last_month < ?2
  )
  SELECT
    SUM(CASE WHEN currency = 'SAR' THEN signed_amount * months - fee ELSE 0 END) AS SAR,
    SUM(CASE WHEN currency = 'MYR' THEN signed_amount * months WHEN destination = 'MYR' THEN received ELSE 0 END) AS MYR,
    SUM(CASE WHEN currency = 'PHP' THEN signed_amount * months WHEN destination = 'PHP' THEN received ELSE 0 END) AS PHP
  FROM closed HAVING COUNT(*) > 0`;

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
  // Use the authenticated identity, never the display name or the client header.
  const investor = user.username === "wmanwar";
  const locked = () => jsonResponse({ error: "Investments are not enabled for this account." }, 403);
  if (request.method === "GET") {
    const month = new URL(request.url).searchParams.get("month");
    if (!validMonth(month)) return invalid();
    // Include adjacent months for outside dates in month and week views.
    const [rows, preference, archived] = await Promise.all([
      db.prepare(
        "SELECT payload FROM expense_entries WHERE user_id = ?1 AND last_month >= ?2 AND first_month <= ?3 ORDER BY rowid DESC"
      ).bind(user.id, offsetMonth(month, -1), offsetMonth(month, 1)).all<{ payload: string }>(),
      db.prepare("SELECT show_calendar FROM expense_preferences WHERE user_id = ?1")
        .bind(user.id).first<{ show_calendar: number }>(),
      db.prepare(archiveSQL).bind(user.id, offsetMonth(month, -1)).first<Balances>()
    ]);
    const entries: Transaction[] = [];
    const funds: Funding[] = [];
    let settings: InvestmentSettings | undefined;
    let view: AccountView | undefined;
    const order:string[] = [];
    for (const row of rows.results) {
      const value: unknown = JSON.parse(row.payload);
      if (validView(value)) view = value;
      else if (validSettings(value)) {
        if (investor) settings = value;
      }
      else if (validEntry(value)) {
        if (value.kind !== "expense" || !value.investment || investor) {
          entries.push(value);
          order.push(value.id);
        }
      }
      else if (validFunding(value)) {
        funds.push(value);
        if (value.kind === "adjustment") order.push(value.id);
      }
      else return jsonResponse({ error: "Unable to read stored transactions." }, 500);
    }
    return jsonResponse({ entries, visible: preference?.show_calendar !== 0,
      ...(investor && {investmentsEnabled:true, settings}),
      view, ...(funds.some(f => f.kind === "adjustment") && {order}),
      ...(funds.length && {funds}), ...(archived && {archived}) });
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
  if (change?.action !== "save") return invalid();
  if (!investor && change.entry && typeof change.entry === "object" &&
    (change.entry.kind === "investment-settings" || "investment" in change.entry ||
      (change.entry.kind === "currency-settings" && change.entry.includeInvestments) ||
      ("category" in change.entry && change.entry.category === "Investment"))) return locked();
  // Index funding, portfolio settings and individual buys across all windows.
  // The expense date still drives the only posting; archiveSQL never counts it too.
  let first = "0000-01", last = "9999-12";
  if (validEntry(change.entry)) {
    if (change.entry.kind !== "expense" || !change.entry.investment) {
      first = change.entry.date.slice(0, 7);
      last = lastMonth(change.entry);
    }
  } else if (!validFunding(change.entry) && !validSettings(change.entry) && !validView(change.entry)) return invalid();
  const entry = change.entry;
  const next = { ...entry, revision: entry.revision + 1 };
  const sql = entry.revision === 0
    ? "INSERT INTO expense_entries(user_id, id, first_month, last_month, payload, revision) " +
      "VALUES (?1, ?2, ?3, ?4, ?5, ?6 + 1) ON CONFLICT(user_id, id) DO NOTHING RETURNING id"
    : "UPDATE expense_entries SET first_month = ?3, last_month = ?4, payload = ?5, revision = ?6 + 1 " +
      "WHERE user_id = ?1 AND id = ?2 AND revision = ?6 RETURNING id";
  const saved = await db.prepare(sql).bind(user.id, entry.id, first, last,
    JSON.stringify(next), entry.revision).first();
  return saved ? jsonResponse({ entry: next }) : conflict();
}
