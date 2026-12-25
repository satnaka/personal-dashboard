import { getAuthenticatedUser, jsonResponse, type DashboardDatabase, type FunctionContext } from "../_shared";
import { syncPayroll } from "../_payroll";
import { validSettings, type InvestmentSettings } from "../../src/lib/investment";
import {
  carryStart, validCarry, type CarryRule, lastMonth, offsetMonth, validEntry, validFunding, validIdentity, validMonth, validView, type AccountView,
  validSkip, type SkippedSalary, type Balances, type Change, type Funding, type Trade, type Transaction
} from "../../src/lib/expenses";

import { replayTrades, replaceTrade } from "../../src/lib/trades";

// Check inventory with exact decimal units in shared code. The same snapshot
// is compared INSIDE the single write, so two tabs cannot spend the same units.
const snapshotSQL = `SELECT json_group_array(payload) AS snapshot FROM (
  SELECT payload FROM expense_entries WHERE user_id=?1 AND first_month='0000-01'
    AND json_type(payload, '$.investment')='object' ORDER BY rowid DESC
)`;
async function tradeGuard(db:DashboardDatabase, userId:number, id:string, next?:Trade) {
  const row = await db.prepare(snapshotSQL).bind(userId).first<{snapshot:string}>();
  if (!row) return conflict();
  const trades = (JSON.parse(row.snapshot) as string[]).map(value=>JSON.parse(value) as Trade);
  const checked = replayTrades(replaceTrade(trades,id,next));
  if (checked.invalid) return jsonResponse({
    error:"Not enough "+checked.invalid.investment.asset+" units in "+checked.invalid.currency+
      " for the sale on "+checked.invalid.date+". Check the purchases and sale dates."
  },409);
  return row.snapshot;
}

// Compress closed periods into three carry amounts. No notes or merchant data
// from old transactions need to cross the network to show a current balance.
const archiveSQL = `
  WITH history AS (
    SELECT first_month, last_month, json_extract(payload, '$.currency') AS currency,
           CASE WHEN json_extract(payload, '$.kind') IN ('credit','sale')
                THEN json_extract(payload, '$.amount') ELSE -json_extract(payload, '$.amount') END AS signed_amount,
           CASE WHEN json_extract(payload, '$.kind') = 'transfer'
                THEN json_extract(payload, '$.fee') ELSE 0 END AS fee,
           CASE WHEN json_extract(payload, '$.kind') = 'transfer'
                THEN json_extract(payload, '$.destination') END AS destination,
           json_extract(payload, '$.received') AS received
    FROM expense_entries WHERE user_id = ?1 AND last_month < ?2
  ), clipped AS (
    SELECT *, max(first_month, CASE currency WHEN 'SAR' THEN ?3 WHEN 'MYR' THEN ?4 ELSE ?5 END) AS start_month
    FROM history
  ), closed AS (
    SELECT *, max(0, 1 + 12 * (substr(last_month,1,4) - substr(start_month,1,4))
              + substr(last_month,6,2) - substr(start_month,6,2)) AS months
    FROM clipped
  )
  SELECT
    SUM(CASE WHEN currency = 'SAR' THEN (signed_amount - fee) * months ELSE 0 END) AS SAR,
    SUM(CASE WHEN currency = 'MYR' THEN signed_amount * months WHEN destination = 'MYR' AND last_month >= ?4 THEN received ELSE 0 END) AS MYR,
    SUM(CASE WHEN currency = 'PHP' THEN signed_amount * months WHEN destination = 'PHP' AND last_month >= ?5 THEN received ELSE 0 END) AS PHP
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
  const load = async (monthlySync?:number) => {
    const month = new URL(request.url).searchParams.get("month");
    if (!validMonth(month)) return invalid();
    // Use the server clock and the same local day as the user's calendar.
    const payrollStart = monthlySync === undefined ? undefined : await syncPayroll(db,user.id,
      new Date(Date.now() - monthlySync * 60_000).toISOString().slice(0,10));
    // Include adjacent months for outside dates in month and week views.
    const [rows, preference] = await Promise.all([
      db.prepare(
        "SELECT payload FROM expense_entries WHERE user_id = ?1 AND last_month >= ?2 AND first_month <= ?3 ORDER BY rowid DESC"
      ).bind(user.id, offsetMonth(month, -1), offsetMonth(month, 1)).all<{ payload: string }>(),
      db.prepare("SELECT show_calendar FROM expense_preferences WHERE user_id = ?1")
        .bind(user.id).first<{ show_calendar: number }>()
    ]);
    const entries: Transaction[] = [];
    const funds: Funding[] = [];
    const carry: CarryRule[] = [];
    const skipped: SkippedSalary[] = [];
    let settings: InvestmentSettings | undefined;
    let view: AccountView | undefined;
    const order:string[] = [];
    for (const row of rows.results) {
      const value: unknown = JSON.parse(row.payload);
      if (validView(value)) view = value;
      else if (validCarry(value)) carry.push(value);
      else if (validSkip(value)) skipped.push(value);
      else if (validSettings(value)) {
        if (investor) settings = value;
      }
      else if (validEntry(value)) {
        if (investor || (value.kind !== "sale" && (value.kind !== "expense" || !value.investment))) {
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
    const start = carryStart(carry, month);
    const archived = await db.prepare(archiveSQL)
      .bind(user.id, offsetMonth(month, -1), start.SAR, start.MYR, start.PHP).first<Balances>();
    return jsonResponse({ entries, visible: preference?.show_calendar !== 0, ...(carry.length && {carry}),
      payrollStart, ...(skipped.length && {skipped}),
      ...(investor && {investmentsEnabled:true, settings}),
      view, ...(funds.some(f => f.kind === "adjustment") && {order}),
      ...(funds.length && {funds}), ...(archived && {archived}) });
  };
  if (request.method === "GET") return load();
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return jsonResponse({ error: "Invalid origin" }, 403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return invalid();
  if (Number(request.headers.get("Content-Length")) > 8192) return invalid();
  const body = await request.text();
  if (new TextEncoder().encode(body).length > 8192) return invalid();
  let change: Change | {action:"sync-payroll"; offset:number};
  try { change = JSON.parse(body); } catch { return invalid(); }

  if (change?.action === "sync-payroll") {
    if (!Number.isInteger(change.offset) || change.offset < -840 || change.offset > 720) return invalid();
    return load(change.offset);
  }
  if (change?.action === "visibility" && typeof change.visible === "boolean") {
    await db.prepare(
      "INSERT INTO expense_preferences(user_id, show_calendar) VALUES (?1, ?2) " +
      "ON CONFLICT(user_id) DO UPDATE SET show_calendar = excluded.show_calendar"
    ).bind(user.id, Number(change.visible)).run();
    return jsonResponse({ visible: change.visible });
  }
  if (change?.action === "remove" && validIdentity(change.id, change.revision)) {
    const guard = investor && !change.id.includes(":") ? await tradeGuard(db,user.id,change.id) : null;
    if (guard instanceof Response) return guard;
    const removed = await db.prepare(
      "DELETE FROM expense_entries WHERE user_id = ?1 AND id = ?2 AND revision = ?3 " +
      `AND (?4 IS NULL OR (${snapshotSQL}) = ?4) RETURNING id`
    ).bind(user.id, change.id, change.revision,guard).first();
    return removed ? jsonResponse({ removed: change.id }) : conflict();
  }
  if (change?.action !== "save") return invalid();
  if (!investor && change.entry && typeof change.entry === "object" &&
    (change.entry.kind === "investment-settings" || change.entry.kind === "sale" || "investment" in change.entry ||
      (change.entry.kind === "currency-settings" && change.entry.includeInvestments) ||
      ("category" in change.entry && change.entry.category === "Investment"))) return locked();
  if (validCarry(change.entry)) {
    const rule = change.entry;
    const extra = change.adjustment;
    if (rule.month !== new URL(request.url).searchParams.get("month") ||
        (extra !== undefined && (!validFunding(extra) || extra.kind !== "adjustment" || extra.revision !== 0 ||
          extra.currency !== rule.currency || extra.date.slice(0,7) !== rule.month))) return invalid();
    const {id, currency, month, includePrevious, manualOpening, revision} = rule;
    const next: CarryRule = {kind:"carry", id, currency, month, includePrevious, manualOpening, revision:revision+1};
    const adjustment = extra && {kind:"adjustment", id:extra.id, date:extra.date, amount:extra.amount, currency, revision:1};
    // Store the boundary and optional difference atomically. A stale tab or
    // retried adjustment must not change just one half of the balance.
    const saved = await db.prepare(`
      INSERT INTO expense_entries(user_id, id, first_month, last_month, payload, revision)
      SELECT ?1, json_extract(value,'$.id'), '0000-01', '9999-12', value, json_extract(value,'$.revision')
      FROM json_each(?2)
      WHERE coalesce((SELECT revision FROM expense_entries WHERE user_id=?1 AND id=?3),0)=?4
        AND NOT EXISTS(SELECT 1 FROM expense_entries WHERE user_id=?1 AND id=?5)
      ON CONFLICT(user_id,id) DO UPDATE SET payload=excluded.payload, revision=excluded.revision
      RETURNING id`).bind(user.id, JSON.stringify(adjustment ? [next,adjustment] : [next]),
        id, revision, adjustment?.id ?? null).first();
    return saved ? jsonResponse({entry:next, adjustment}) : conflict();
  }
  if (change.adjustment !== undefined) return invalid();
  // Index funding, portfolio settings and individual trades across all windows.
  // The transaction date drives the only posting; archiveSQL never counts it too.
  let first = "0000-01", last = "9999-12";
  if (validEntry(change.entry)) {
    if (change.entry.kind !== "sale" && (change.entry.kind !== "expense" || !change.entry.investment)) {
      first = change.entry.date.slice(0, 7);
      last = lastMonth(change.entry);
    }
  } else if (!validFunding(change.entry) && !validSettings(change.entry) && !validView(change.entry) && !validSkip(change.entry)) return invalid();
  const entry = change.entry;
  const trade = entry.kind==="sale" || (entry.kind==="expense" && entry.investment) ? entry : undefined;
  const guard = investor && (trade || (entry.revision > 0 && !entry.id.includes(":")))
    ? await tradeGuard(db,user.id,entry.id,trade) : null;
  if (guard instanceof Response) return guard;
  const unchanged = `(?7 IS NULL OR (${snapshotSQL}) = ?7)`;
  const next = { ...entry, revision: entry.revision + 1 };
  const sql = entry.revision === 0
    ? "INSERT INTO expense_entries(user_id, id, first_month, last_month, payload, revision) " +
      `SELECT ?1, ?2, ?3, ?4, ?5, ?6 + 1 WHERE ${unchanged} ON CONFLICT(user_id, id) DO NOTHING RETURNING id`
    : "UPDATE expense_entries SET first_month = ?3, last_month = ?4, payload = ?5, revision = ?6 + 1 " +
      `WHERE user_id = ?1 AND id = ?2 AND revision = ?6 AND ${unchanged} RETURNING id`;
  const saved = await db.prepare(sql).bind(user.id, entry.id, first, last,
    JSON.stringify(next), entry.revision,guard).first();
  return saved ? jsonResponse({ entry: next }) : conflict();
}
