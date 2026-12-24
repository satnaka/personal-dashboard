import { useState } from "react";
import {
  ArrowDownLeft, ArrowUpRight, Banknote, Bus, ChevronRight, GraduationCap,
  Heart, House, Plane, Popcorn, Repeat2, Search, ShoppingBag, ShoppingCart, Stethoscope,
  TrendingUp, Utensils, X, Zap
} from "lucide-react";
import { dateLabel } from "../lib/calendar";
import { parseDateKey } from "../lib/duty";
import { amountText, money, type Account, type StatementRow } from "../lib/expenses";
import { periodName } from "./SalaryHistory";
import { masked } from "./ExpenseOverview";

const icons = {
  "Food & dining": Utensils, Groceries: ShoppingCart, Transport: Bus, Housing: House,
  Utilities: Zap, Shopping: ShoppingBag, Health: Stethoscope, Family: Heart, Subscriptions: Repeat2,
  Travel: Plane, Leisure: Popcorn, Education: GraduationCap, Investment: TrendingUp, Other: Banknote
};

interface Props {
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
  if (entry.kind === "salary") return "Work month · " + periodName(entry.workMonth);
  if (entry.kind === "expense") return entry.category + (entry.monthly ? " · Monthly" : "");
  return value > 0 ? "From SAR" : "To " + entry.destination;
}

export function TransactionHistory({ account, hidden, day, clearDay, edit, add }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const term = query.trim().toLowerCase();
  const groups = new Map<string, StatementRow[]>();
  let incoming = 0, outgoing = 0;
  for (const row of account.items) {
    const {entry, value, date} = row;
    if (day && date !== day) continue;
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
        {["All", "Expenses", "Transfers", "Monthly"].map(type =>
          <button key={type} aria-pressed={filter === type} onClick={() => setFilter(type)}>{type}</button>)}
      </div>
      <div className="flow-total">
        <span><ArrowDownLeft size={14} /> In {hidden ? masked : amountText(incoming)}</span>
        <span>Out {hidden ? masked : amountText(outgoing)} <ArrowUpRight size={14} /></span>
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
              <span>{hidden ? masked : (net > 0 ? "+" : "") + money(net, account.currency)}</span>
            </header>
            {rows.map(row => {
              const {entry, value} = row;
              const Icon = entry.kind === "salary" || entry.kind === "adjustment" ? Banknote : entry.kind === "transfer" ?
                value > 0 ? ArrowDownLeft : ArrowUpRight : icons[entry.category];
              return (
                <button key={entry.id} onClick={() => edit(entry)} className="transaction-row" data-credit={value > 0}>
                  <i><Icon size={18} /></i>
                  <span><b>{entry.kind === "adjustment" ? "Balance adjustment" : entry.kind === "salary" ? "Salary" : entry.title}</b>
                    <small>{category(row)}{"method" in entry && " · " + entry.method}</small></span>
                  <span className="statement-amount">
                    <strong>{hidden ? masked : (value > 0 ? "+" : "") + amountText(value)}</strong>
                    <small>{row.scheduled ? "Scheduled" : "Bal. " + (hidden ? masked : amountText(row.balance))}</small>
                  </span>
                  <ChevronRight size={15} />
                </button>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
