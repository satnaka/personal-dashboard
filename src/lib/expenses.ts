import { saleProceeds, validAsset, validPurchase, type Fill, type InvestmentSettings, type Purchase } from "./investment";

export const CURRENCIES = ["SAR", "MYR", "PHP"] as const;
export type Currency = typeof CURRENCIES[number];
export type Destination = Exclude<Currency, "SAR">;
export const CATEGORIES = [
  "Food & dining", "Groceries", "Transport", "Gas/Fuel", "Housing", "Utilities", "Shopping",
  "Card", "Loan", "Tabby/Tamara", "Health", "Family", "Subscriptions", "Travel", "Leisure",
  "Education", "Investment", "Other"
] as const;
export type Category = typeof CATEGORIES[number];
export const MONEY_IN_TYPES = ["Money borrowed", "Debt repaid to me", "Refund", "Gift", "Side income", "Other"] as const;
export const METHODS = ["Card", "Cash", "Bank", "Wallet", "Other"] as const;

interface RecordBase {
  id: string;
  revision: number;
  date: string;
  title: string;
  amount: number; // All monetary values are integer hundredths, including fees.
  method: typeof METHODS[number];
  reference: string;
  notes: string;
}

export interface Expense extends RecordBase {
  kind: "expense";
  currency: Currency;
  category: Category;
  investment?: Purchase;
  monthly: boolean;
  until: string; // inclusive YYYY-MM, blank for no end
}

export interface Transfer extends RecordBase {
  kind: "transfer";
  currency: "SAR";
  destination: Destination;
  received: number;
  fee: number;
  /** Destination units per SAR, only when explicitly quoted. Keep all entered digits. */
  exchangeRate?: string;
}

export interface MoneyIn extends RecordBase {
  kind: "credit";
  currency: Currency;
  source: typeof MONEY_IN_TYPES[number];
}

export interface Sale extends RecordBase {
  kind: "sale";
  currency: Currency;
  investment: {asset:string; fill:Fill};
}
export type Trade = Expense | Sale;
export type Transaction = Trade | Transfer | MoneyIn;
export type Balances = Record<Currency, number>;

interface Fund {
  id: string;
  revision: number;
  currency: Currency;
  amount: number;
}
export interface SalaryPayment extends Fund {
  kind: "salary";
  automatic?: boolean;
  currency: "SAR";
  workMonth: string;
  date: string;
  base: number;
  overtime: number;
  night: number;
}
// Retain only the occupied month and revision after deleting a payment.
export interface SkippedSalary {
  kind: "salary-skip";
  id: string;
  revision: number;
}
export function validSkip(value: unknown): value is SkippedSalary {
  const entry = value as SkippedSalary;
  return !!entry && entry.kind === "salary-skip" && validIdentity(entry.id,entry.revision)
    && entry.id.startsWith("salary:") && validMonth(entry.id.slice(7));
}
export interface OpeningBalance extends Fund {
  kind: "opening";
}
export interface Adjustment extends Fund {
  kind: "adjustment";
  date: string;
}
export interface CarryRule {
  kind: "carry";
  id: string;
  currency: Currency;
  month: string;
  includePrevious: boolean;
  manualOpening?: number;
  revision: number;
}
export function validCarry(value: unknown): value is CarryRule {
  const rule = value as CarryRule;
  return !!rule && rule.kind === "carry" && CURRENCIES.includes(rule.currency) && validMonth(rule.month)
    && rule.id === "carry:"+rule.currency+":"+rule.month && typeof rule.includePrevious === "boolean"
    && (rule.manualOpening === undefined || (!rule.includePrevious &&
      Number.isSafeInteger(rule.manualOpening) && Math.abs(rule.manualOpening) < 10_000_000_000))
    && Number.isSafeInteger(rule.revision) && rule.revision >= 0;
}
export interface AccountView {
  id: "view:currencies";
  kind: "currency-settings";
  currencies: Currency[];
  includeInvestments?: boolean;
  revision: number;
}
export function validView(value: unknown): value is AccountView {
  const v = value as AccountView;
  return !!v && v.kind === "currency-settings" && v.id === "view:currencies"
    && (v.includeInvestments === undefined || typeof v.includeInvestments === "boolean")
    && Number.isSafeInteger(v.revision) && v.revision >= 0 && Array.isArray(v.currencies)
    && v.currencies.length > 0 && new Set(v.currencies).size === v.currencies.length
    && v.currencies.every(c => CURRENCIES.includes(c));
}
export type Funding = SalaryPayment | OpeningBalance | Adjustment;
export type LedgerEntry = Transaction | Funding | InvestmentSettings | AccountView | SkippedSalary | CarryRule;
export interface Ledger {
  entries: Transaction[];
  payrollStart?: string;
  skipped?: SkippedSalary[];
  visible: boolean;
  funds?: Funding[];
  carry?: CarryRule[];
  archived?: Balances;
  investmentsEnabled?: boolean;
  settings?: InvestmentSettings;
  view?: AccountView;
  order?: string[];
}

export type Change =
  | { action: "save"; entry: LedgerEntry; adjustment?: Adjustment }
  | { action: "remove"; id: string; revision: number }
  | { action: "visibility"; visible: boolean };

export function parseAmount(input: string): number | null {
  const match = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
}

export function parseBalance(input: string) {
  const text = input.trim();
  const amount = parseAmount(text.replace(/^-/,""));
  return amount === null ? null : text.startsWith("-") ? -amount : amount;
}

// Both currencies have 100 minor units per unit. Multiply the sent amount
// (excluding the SAR fee) by the exact quote, then round half up once.
export function convertTransfer(sent: number, rate: string): number | null {
  if (!validAmount(sent) || typeof rate !== "string" || !/^\d{1,8}(?:\.\d{1,8})?$/.test(rate)) return null;
  const [whole, fraction = ""] = rate.split(".");
  const scale = 10n ** BigInt(fraction.length);
  const units = BigInt(sent) * BigInt(whole + fraction);
  const rounded = Number((units + scale / 2n) / scale);
  return validAmount(rounded) ? rounded : null;
}

const decimals = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function amountText(amount: number) {
  return decimals.format(amount / 100);
}

export function money(amount: number, currency: Currency = "SAR") {
  return currency + " " + amountText(amount);
}

export function validMonth(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value);
}

export function offsetMonth(month: string, offset: number) {
  const index = Number(month.slice(5)) - 1 + offset;
  return String(Number(month.slice(0, 4)) + Math.floor(index / 12)).padStart(4, "0")
    + "-" + String((index % 12 + 12) % 12 + 1).padStart(2, "0");
}

export function daysInMonth(month: string) {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
}

function validDate(date: string) {
  return typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) && validMonth(date.slice(0, 7))
    && Number(date.slice(8)) > 0 && Number(date.slice(8)) <= daysInMonth(date.slice(0, 7));
}

export function validIdentity(id: unknown, revision: unknown) {
  return typeof id === "string" && /^(?:[a-zA-Z0-9_-]{1,80}|salary:\d{4}-\d{2}|opening:(?:SAR|MYR|PHP)|adjustment:[a-zA-Z0-9_-]{1,64})$/.test(id)
    && typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 0;
}

function validAmount(value: number, min = 1) {
  return Number.isInteger(value) && value >= min && value < 10_000_000_000;
}

export function validEntry(value: unknown): value is Transaction {
  if (!value || typeof value !== "object") return false;
  const e = value as Transaction;
  if (!validIdentity(e.id, e.revision) || e.id.includes(":") || !validDate(e.date) || !validAmount(e.amount)
    || typeof e.title !== "string" || !e.title.trim() || e.title.length > 100
    || typeof e.reference !== "string" || e.reference.length > 80
    || typeof e.notes !== "string" || e.notes.length > 600 || !METHODS.includes(e.method)) return false;
  if (e.kind === "sale") {
    return CURRENCIES.includes(e.currency) && validAsset(e.investment?.asset)
      && !!e.investment.fill && saleProceeds(e.investment.fill) === e.amount
      && !("monthly" in e || "destination" in e);
  }
  if (e.kind === "credit") {
    return CURRENCIES.includes(e.currency) && MONEY_IN_TYPES.includes(e.source)
      && !("monthly" in e || "investment" in e || "destination" in e);
  }
  if (e.kind === "transfer") {
    return e.currency === "SAR" && (e.destination === "MYR" || e.destination === "PHP")
      && validAmount(e.received) && validAmount(e.fee, 0)
      && (e.exchangeRate === undefined || convertTransfer(e.amount, e.exchangeRate) === e.received);
  }
  return e.kind === "expense" && CURRENCIES.includes(e.currency) && CATEGORIES.includes(e.category)
    && (e.category === "Investment" ? !e.monthly && validPurchase(e.investment, e.amount) : e.investment === undefined)
    && typeof e.monthly === "boolean"
    && (e.until === "" || (e.monthly && validMonth(e.until) && e.until >= e.date.slice(0, 7)));
}

export function validFunding(value: unknown): value is Funding {
  if (!value || typeof value !== "object") return false;
  const e = value as Funding;
  if (!validIdentity(e.id, e.revision)) return false;
  if (e.kind === "adjustment") {
    return e.id.startsWith("adjustment:") && CURRENCIES.includes(e.currency) && validDate(e.date)
      && Number.isSafeInteger(e.amount) && e.amount !== 0;
  }
  if (e.kind === "opening") {
    return CURRENCIES.includes(e.currency) && e.id === "opening:" + e.currency && validAmount(e.amount, 0);
  }
  return e.kind === "salary" && e.currency === "SAR" && validMonth(e.workMonth)
    && (e.automatic === undefined || typeof e.automatic === "boolean")
    && e.id === "salary:" + e.workMonth && validDate(e.date)
    && e.date.slice(0,7) === offsetMonth(e.workMonth, 1) && validAmount(e.amount)
    && [e.base, e.overtime, e.night].every(n => validAmount(n, 0));
}

export function lastMonth(entry: Transaction) {
  return entry.kind === "expense" && entry.monthly ? entry.until || "9999-12" : entry.date.slice(0, 7);
}

export function supportsInstallments(category: Category) {
  return category === "Loan" || category === "Tabby/Tamara";
}

// A plan is one ordinary monthly expense with an inclusive end. Derive the
// count from those dates so edits never leave a second payment schedule behind.
export function installmentEnd(start: string, months: string) {
  const count = Number(months);
  if (!validDate(start) || !/^\d+$/.test(months) || !Number.isSafeInteger(count) || count < 1) return null;
  const end = offsetMonth(start.slice(0, 7), count - 1);
  return validMonth(end) ? end : null;
}

function paymentDate(start: string, month: string, last = daysInMonth(month)) {
  return month + "-" + String(Math.min(last, Number(start.slice(8)))).padStart(2, "0");
}

export function installmentProgress(plan: Pick<Expense, "category" | "date" | "monthly" | "until">, asOf: string) {
  if (!supportsInstallments(plan.category) || !plan.monthly || !plan.until) return null;
  const first = monthNumber(plan.date.slice(0, 7));
  const total = monthNumber(plan.until) - first + 1;
  const month = asOf.slice(0, 7);
  const due = monthNumber(month) - first + Number(asOf >= paymentDate(plan.date, month));
  const paid = Math.max(0, Math.min(total, due));
  return { total, paid, remaining: total - paid, finalDate: paymentDate(plan.date, plan.until) };
}

// Keep one source row per bill. Clamp from the original day every time so that
// a bill on Jan 31 falls on Feb 28/29 and then Mar 31, with no date drift.
export interface Posting {
  entry: Transaction | SalaryPayment | Adjustment;
  date: string;
  currency: Currency;
  value: number; // signed in this currency only
}

export function postings(entries: Transaction[], month: string): Posting[] {
  const result: Posting[] = [];
  const last = daysInMonth(month);
  for (const entry of entries) {
    if (month < entry.date.slice(0, 7) || month > lastMonth(entry)) continue;
    const date = paymentDate(entry.date, month, last);
    if (entry.kind === "transfer") {
      result.push({ entry, date, currency: "SAR", value: -(entry.amount + entry.fee) });
      result.push({ entry, date, currency: entry.destination, value: entry.received });
    } else {
      result.push({ entry, date, currency: entry.currency, value: entry.kind === "expense" ? -entry.amount : entry.amount });
    }
  }
  return result.sort((a, b) => b.date.localeCompare(a.date));
}

export interface StatementRow extends Posting {
  balance: number;
  scheduled: boolean;
}

export function account(rows: Posting[], currency: Currency, previousBalance = 0, cutoff = "9999-12-31", rule?: CarryRule) {
  const includePrevious = rule?.includePrevious ?? true;
  const opening = includePrevious ? previousBalance : rule?.manualOpening ?? 0;
  // D1 returns newest first. Walk forward before the UI sorts or filters,
  // so a search never changes the balance that followed a transaction.
  const items: StatementRow[] = [];
  let adjustment = 0, moneyIn = 0, saleIncome = 0;
  let spent = 0, invested = 0, received = 0, sent = 0, fees = 0, paid = 0, projected = opening;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.currency !== currency) continue;
    const { entry, value } = row;
    const scheduled = row.date > cutoff;
    projected += value;
    items.push({ ...row, balance: projected, scheduled });
    if (scheduled) continue;
    if (entry.kind === "adjustment") adjustment += value;
    else if (entry.kind === "salary") paid += value;
    else if (entry.kind === "credit") moneyIn += value;
    else if (entry.kind === "sale") saleIncome += value;
    else if (entry.kind === "expense") {
      spent -= value;
      if (entry.investment) invested -= value;
    }
    else if (value > 0) received += value;
    else {
      sent += entry.amount;
      fees += entry.fee;
    }
  }
  const net = adjustment + paid + moneyIn + saleIncome + received - spent - sent - fees;
  return { items: items.reverse(), currency, spent, invested, adjustment, moneyIn, saleIncome, received, sent, fees, paid, net,
    opening, previousBalance, includePrevious, rule, balance: opening + net, projected };
}

function monthNumber(key: string) {
  return Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7));
}

// Only older boundaries affect last month's closing cash. Keep the current
// month's choice reversible, even when prior transactions are later edited.
export function carryStart(rules: CarryRule[] = [], month: string) {
  const start = { SAR:"0000-01", MYR:"0000-01", PHP:"0000-01" };
  for (const rule of rules) {
    if (!rule.includePrevious && rule.month < month && rule.month > start[rule.currency]) {
      start[rule.currency] = rule.month;
    }
  }
  return start;
}

// Archived rows end before the calendar window. Rows that overlap it
// (including long-running bill series) are counted here, never in both.
export function statements(ledger: Ledger, month: string, today: string) {
  const opening: Balances = { SAR: 0, MYR: 0, PHP: 0, ...ledger.archived };
  const start = carryStart(ledger.carry, month);
  // Closed transactions are already clipped to the last reset per currency.
  // Seed that window once, even when the opening month is now archived.
  for (const rule of ledger.carry ?? []) {
    if (rule.month === start[rule.currency]) opening[rule.currency] += rule.manualOpening ?? 0;
  }
  const rows = postings(ledger.entries, month);
  for (const entry of ledger.entries) {
    const first = entry.date.slice(0,7);
    if (first >= month) continue;
    if (entry.kind === "transfer") {
      // A transfer crosses two independent account boundaries.
      if (first >= start.SAR) opening.SAR -= entry.amount + entry.fee;
      if (first >= start[entry.destination]) opening[entry.destination] += entry.received;
      continue;
    }
    const count = Math.min(monthNumber(month), monthNumber(lastMonth(entry)) + 1)
      - Math.max(monthNumber(first), monthNumber(start[entry.currency]));
    if (count <= 0) continue;
    if (entry.kind === "expense") opening[entry.currency] -= entry.amount * count;
    else opening[entry.currency] += entry.amount;
  }
  for (const entry of ledger.funds ?? []) {
    if (entry.kind === "opening") {
      if (start[entry.currency] === "0000-01") opening[entry.currency] += entry.amount;
    }
    else if (entry.date.slice(0,7) < start[entry.currency]) continue;
    else if (entry.date.slice(0,7) < month) opening[entry.currency] += entry.amount;
    else if (entry.date.slice(0,7) === month) {
      rows.push({entry, currency: entry.currency, value: entry.amount, date: entry.date});
    }
  }
  // Salary posts before debits on the same date. A future month is a projection.
  const order = new Map(ledger.order?.map((id,i) => [id,i]));
  const rank = (row: Posting) => row.entry.kind === "salary" ? Infinity : order.get(row.entry.id) ?? 0;
  rows.sort((a,b) => b.date.localeCompare(a.date) || rank(a) - rank(b));
  const cutoff = month === today.slice(0,7) ? today : month + "-31";
  return CURRENCIES.map(unit => account(rows, unit, opening[unit], cutoff,
    ledger.carry?.find(rule=>rule.month===month && rule.currency===unit)));
}

export type Account = ReturnType<typeof account>;

export function afterTransfers(pay: number, sar: Account) {
  return Math.round(pay * 100) - sar.sent - sar.fees;
}

export interface DailyTotal { currency: Currency; spent: number; sent: number }
export function calendarTotals(entries: Transaction[], month: string) {
  const days = new Map<string, DailyTotal[]>();
  for (const offset of [-1, 0, 1]) {
    for (const { currency, date, entry, value } of postings(entries, offsetMonth(month, offset))) {
      if (value > 0) continue; // Don't count a transfer receipt as spending.
      const totals = days.get(date) ?? [];
      let total = totals.find(row => row.currency === currency);
      if (!total) {
        total = { currency, spent: 0, sent: 0 };
        totals.push(total);
        totals.sort((a,b) => CURRENCIES.indexOf(a.currency) - CURRENCIES.indexOf(b.currency));
        days.set(date, totals);
      }
      if (entry.kind === "expense") total.spent -= value;
      else total.sent -= value;
    }
  }
  return days;
}
