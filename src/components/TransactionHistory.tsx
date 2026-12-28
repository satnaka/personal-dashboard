import { roll } from "./NumberTicker";
import { useState } from "react";
import {
  ArrowDownLeft, ArrowUpRight, Banknote, Bus, CalendarClock, ChevronRight, CreditCard, Fuel, GraduationCap,
  Heart, House, Landmark, Plane, Popcorn, Repeat2, Search, ShoppingBag, ShoppingCart, Stethoscope,
  Trash2, TrendingUp, Utensils, X, Zap
} from "lucide-react";
import { dateLabel } from "../lib/calendar";
import { parseDateKey } from "../lib/duty";
import { amountText, installmentProgress, money, type Account, type StatementRow, type SalaryPayment } from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";
import { Dialog } from "./CalendarParts";
import { periodName } from "./SalaryHistory";
import { masked } from "./ExpenseOverview";

const icons = {
  "Food & dining": Utensils, Groceries: ShoppingCart, Transport: Bus, "Gas/Fuel": Fuel, Housing: House,
  Card: CreditCard, Loan: Landmark, "Tabby/Tamara": CalendarClock,
  Utilities: Zap, Shopping: ShoppingBag, Health: Stethoscope, Family: Heart, Subscriptions: Repeat2,
  Travel: Plane, Leisure: Popcorn, Education: GraduationCap, Investment: TrendingUp, Other: Banknote
};

interface Props {
  book: ExpenseBook;
  account: Account;
  hidden: boolean;
  day: string;
  clearDay: () => void;
  edit: (entry: StatementRow["entry"]) => void;
  add: () => void;
}

function category({entry, value}: StatementRow) {
  if (entry.kind === "adjustment") return "Manual correction";
  if (entry.kind === "expense" && entry.investment) return "Investment · " + entry.investment.asset;
  if (entry.kind === "salary") return (entry.automatic ? "Auto · " : "Work month · ") + periodName(entry.workMonth);
  if (entry.kind === "sale") return "Spot sale · " + entry.investment.asset;
  if (entry.kind === "credit") return entry.source === entry.title ? "Money in" : entry.source;
  if (entry.kind === "expense") return entry.category + (entry.monthly ? " · Monthly" : "");
  return value > 0 ? "From SAR" : "To " + entry.destination;
}

function InstallmentStatus({row, today, hidden}: {row: StatementRow; today: string; hidden: boolean}) {
  if (row.entry.kind !== "expense") return null;
  // Match the statement: current cash stops at today; future months are projections.
  const projected = row.date.slice(0, 7) > today.slice(0, 7);
  const plan = installmentProgress(row.entry, projected || row.date <= today ? row.date : today);
  if (!plan) return null;
  const {paid, total, remaining} = plan;
  return <small className="installment-status" data-complete={!remaining && !projected}>
    <span>{paid}/{total} {projected ? "projected" : "paid"}</span>
    <span>{remaining ? remaining + " left" : projected ? "Final installment" : "Paid in full"}</span>
    {remaining > 0 && !hidden && <span>{roll(money(remaining * row.entry.amount, row.currency))}</span>}
  </small>;
}

export function TransactionHistory({ account, hidden, day, clearDay, edit, add, book }: Props) {
  const [deleting, setDeleting] = useState<SalaryPayment | null>(null);
  const [error, setError] = useState("");
  async function deleteSalary() {
    if (!deleting || book.busy) return;
    try {
      await book.removePayment(deleting);
      setDeleting(null);
    } catch (err) { setError((err as Error).message); }
  }
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const term = query.trim().toLowerCase();
  const groups = new Map<string, StatementRow[]>();
  let incoming = 0, outgoing = 0;
  for (const row of account.items) {
    const {entry, value, date} = row;
    if (day && date !== day) continue;
    if (filter === "IN" && (value <= 0 || date > book.today || entry.kind === "adjustment")) continue;
    if (filter === "Expenses" && entry.kind !== "expense") continue;
    if (filter === "Transfers" && entry.kind !== "transfer") continue;
    if (filter === "Monthly" && !(entry.kind === "expense" && entry.monthly)) continue;
    const details = entry.kind === "adjustment" ? ["Balance adjustment"] : entry.kind === "salary" ? ["Salary", entry.workMonth] :
      [entry.title, entry.method, entry.notes, entry.reference];
    if (term && ![...details, category(row), date]
      .join(" ").toLowerCase().includes(term)) continue;
    if (!row.scheduled && entry.kind !== "adjustment") {
      if (value < 0) outgoing -= value;
      else incoming += value;
    }
    const items = groups.get(date) ?? [];
    items.push(row);
    groups.set(date, items);
  }
  const total = incoming + outgoing;
  const inPercent = total ? incoming / total * 100 : 0;
  return (
    <section className="history">
      <header><h2>Transactions</h2>
        {day && <button onClick={clearDay} className="date-chip">
          {dateLabel(parseDateKey(day), { month:"short", day:"numeric" })}<X size={13} />
        </button>}
      </header>
      <label className="search">
        <Search size={16} />
        <input type="search" aria-label="Search transactions" placeholder="Name, category, reference or note"
          value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      <div className="flow-filters">
        {["All", "IN", "Expenses", "Transfers", "Monthly"].map(type =>
          <button key={type} aria-pressed={filter === type} onClick={() => setFilter(type)}>{type}</button>)}
      </div>
      <div className="flow-total">
        <span><ArrowDownLeft size={14} /> In {hidden ? masked : roll(amountText(incoming))}</span>
        <span>Out {hidden ? masked : roll(amountText(outgoing))} <ArrowUpRight size={14} /></span>
        <div>{!hidden && !!total && <>
          <i style={{width: inPercent + "%"}} /><i style={{width: 100 - inPercent + "%"}} />
        </>}</div>
      </div>
      {!groups.size && <div className="history-empty">
        <strong>{account.items.length ? "No matching transactions" : "No " + account.currency + " transactions yet"}</strong>
        {account.items.length && (term || filter !== "All") ?
          <button onClick={() => { setQuery(""); setFilter("All"); }}>Clear filters</button>
          : <button onClick={add}>Add an expense</button>}
      </div>}
      {[...groups].map(([date, rows]) => {
        const net = rows.reduce((sum, row) => sum + row.value, 0);
        return (
          <div key={date} className="transaction-group">
            <header>
              <time>{dateLabel(parseDateKey(date), { weekday:"short", day:"numeric", month:"short" })}</time>
              <span>{hidden ? masked : roll((net > 0 ? "+" : "") + money(net, account.currency))}</span>
            </header>
            {rows.map(row => {
              const {entry, value} = row;
              const Icon = entry.kind === "salary" || entry.kind === "adjustment" ? Banknote : entry.kind === "transfer" ?
                value > 0 ? ArrowDownLeft : ArrowUpRight : entry.kind === "credit" || entry.kind === "sale" ? ArrowDownLeft : icons[entry.category];
              return (
                <div key={entry.id} className="transaction-actions">
                <button onClick={() => edit(entry)} className="transaction-row" data-credit={value > 0}>
                  <i><Icon size={18} /></i>
                  <span><b>{(entry.kind === "salary" || entry.kind === "credit" || entry.kind === "sale") && date <= book.today && <span className="entry-in">IN </span>}
                    {entry.kind === "adjustment" ? "Balance adjustment" : entry.kind === "salary" ? "Salary" : entry.title}</b>
                    <small>{entry.kind==="transfer" ? roll(category(row)) : category(row)}
                      {"method" in entry && (entry.kind !== "expense" || entry.method !== entry.category) && " · " + entry.method}</small></span>
                  <span className="statement-amount">
                    <strong>{hidden ? masked : roll((value > 0 ? "+" : "") + amountText(value))}</strong>
                    <small>{date > book.today ? "Scheduled" : hidden ? "Bal. "+masked : roll("Bal. "+amountText(row.balance))}</small>
                  </span>
                  <ChevronRight size={15} />
                  <InstallmentStatus row={row} today={book.today} hidden={hidden} />
                </button>
                {entry.kind === "salary" && <button className="salary-delete" aria-label="Delete salary"
                  title="Delete salary" onClick={() => { setError(""); setDeleting(entry); }}>
                  <Trash2 size={16}/>
                </button>}
                </div>
              );
            })}
          </div>
        );
      })}
      {deleting && <Dialog title="Delete salary?" onClose={() => { if (!book.busy) setDeleting(null); }}>
        <div className="pay-history">
          <p>{hidden ? masked : roll(money(deleting.amount))} · {periodName(deleting.workMonth)} salary
            <br/>Payment date: {dateLabel(parseDateKey(deleting.date), {dateStyle:"medium"})}</p>
          <strong>Cash balance after deletion: {hidden ? masked : roll(money(account.balance -
            (account.items.find(r => r.entry.id === deleting.id)?.scheduled ? 0 : deleting.amount)))}</strong>
          <small>This removes the payment and recalculates later balances. Automatic pay will skip this month. Your shifts and salary settings stay unchanged.</small>
          {error && <p role="alert" className="ledger-error">{error}</p>}
          <div className="duty-modal-actions">
            <button className="secondary-button" disabled={book.busy} onClick={() => setDeleting(null)}>Cancel</button>
            <button className="delete-button" disabled={book.busy} onClick={deleteSalary}>Confirm deletion</button>
          </div>
        </div>
      </Dialog>}
    </section>
  );
}
