import { isDashboardPayload, type DashboardDatabase } from "./_shared";
import { normalizeDashboardState } from "../src/lib/dashboardState";
import { automaticPay, pendingMonths, payrollStart } from "../src/lib/payroll";

// Run on an authenticated ledger sync, not on a GET. A missed payday is
// posted on the next sync with its original date, regardless of selected month.
export async function syncPayroll(db:DashboardDatabase,userId:number,today:string) {
  const account = await db.prepare(
    "SELECT created_at, (SELECT json_group_array(id) FROM expense_entries " +
    "WHERE user_id=?1 AND id LIKE 'salary:%') AS occupied FROM users WHERE id=?1"
  ).bind(userId).first<{created_at:string;occupied:string}>();
  if (!account) throw new Error("Missing account");
  const start = payrollStart(account.created_at);
  const taken = new Set<string>(JSON.parse(account.occupied));
  const missing = pendingMonths(start,today,taken);
  if (!missing.length) return start;
  const row = await db.prepare("SELECT payload FROM dashboard_state WHERE user_id=?1")
    .bind(userId).first<{payload:string}>();
  if (!row) return start;
  const payload:unknown = JSON.parse(row.payload);
  const state = isDashboardPayload(payload) && normalizeDashboardState(payload,"light");
  if (!state) throw new Error("Invalid pay summary");
  const due = automaticPay(missing,state.shifts,state.salary);
  if (due.length) {
    // The primary key serialises competing sessions and protects overrides.
    await db.prepare(
      "INSERT INTO expense_entries(user_id,id,first_month,last_month,revision,payload) "+
      "SELECT ?1,json_extract(value,'$.id'),'0000-01','9999-12',1,value FROM json_each(?2) "+
      "WHERE true ON CONFLICT(user_id,id) DO NOTHING"
    ).bind(userId,JSON.stringify(due.map(e=>({...e,revision:1})))).run();
  }
  return start;
}
