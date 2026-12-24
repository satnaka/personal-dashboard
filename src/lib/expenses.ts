export const CURRENCIES = ["SAR", "MYR", "PHP"] as const;
export type Currency = typeof CURRENCIES[number];
export type Destination = Exclude<Currency, "SAR">;
export const CATEGORIES = [
  "Food & dining", "Groceries", "Transport", "Housing", "Utilities", "Shopping",
  "Health", "Family", "Subscriptions", "Travel", "Leisure", "Education", "Other"
] as const;
export type Category = typeof CATEGORIES[number];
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
  monthly: boolean;
  until: string; // inclusive YYYY-MM, blank for no end
}

export interface Transfer extends RecordBase {
  kind: "transfer";
  currency: "SAR";
  destination: Destination;
  received: number;
  fee: number;
}

export type Transaction = Expense | Transfer;
export interface Ledger {
  entries: Transaction[];
  visible: boolean;
}

export type Change =
  | { action: "save"; entry: Transaction }
  | { action: "remove"; id: string; revision: number }
  | { action: "visibility"; visible: boolean };

export function parseAmount(input: string): number | null {
  const match = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0"));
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
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id)
    && typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 0;
}

function validAmount(value: number, min = 1) {
  return Number.isInteger(value) && value >= min && value < 10_000_000_000;
}

export function validEntry(value: unknown): value is Transaction {
  if (!value || typeof value !== "object") return false;
  const e = value as Transaction;
  if (!validIdentity(e.id, e.revision) || !validDate(e.date) || !validAmount(e.amount)
    || typeof e.title !== "string" || !e.title.trim() || e.title.length > 100
    || typeof e.reference !== "string" || e.reference.length > 80
    || typeof e.notes !== "string" || e.notes.length > 600 || !METHODS.includes(e.method)) return false;
  if (e.kind === "transfer") {
    return e.currency === "SAR" && (e.destination === "MYR" || e.destination === "PHP")
      && validAmount(e.received) && validAmount(e.fee, 0);
  }
  return e.kind === "expense" && CURRENCIES.includes(e.currency) && CATEGORIES.includes(e.category)
    && typeof e.monthly === "boolean"
    && (e.until === "" || (e.monthly && validMonth(e.until) && e.until >= e.date.slice(0, 7)));
}

export function lastMonth(entry: Transaction) {
  return entry.kind === "expense" && entry.monthly ? entry.until || "9999-12" : entry.date.slice(0, 7);
}

// Keep one source row per bill. Clamp from the original day every time so that
// a bill on Jan 31 falls on Feb 28/29 and then Mar 31, with no date drift.
export interface Posting {
  entry: Transaction;
  date: string;
  currency: Currency;
  value: number; // signed in this currency only
}

export function postings(entries: Transaction[], month: string): Posting[] {
  const result: Posting[] = [];
  const last = daysInMonth(month);
  for (const entry of entries) {
    if (month < entry.date.slice(0, 7) || month > lastMonth(entry)) continue;
    const date = month + "-" + String(Math.min(last, Number(entry.date.slice(8)))).padStart(2, "0");
    if (entry.kind === "transfer") {
      result.push({ entry, date, currency: "SAR", value: -(entry.amount + entry.fee) });
      result.push({ entry, date, currency: entry.destination, value: entry.received });
    } else {
      result.push({ entry, date, currency: entry.currency, value: -entry.amount });
    }
  }
  return result.sort((a, b) => b.date.localeCompare(a.date));
}

export function account(rows: Posting[], currency: Currency) {
  const items = rows.filter(row => row.currency === currency);
  let spent = 0, received = 0, sent = 0, fees = 0;
  for (const { entry, value } of items) {
    if (entry.kind === "expense") spent -= value;
    else if (value > 0) received += value;
    else {
      sent += entry.amount;
      fees += entry.fee;
    }
  }
  return { items, currency, spent, received, sent, fees, net: received - spent - sent - fees };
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
