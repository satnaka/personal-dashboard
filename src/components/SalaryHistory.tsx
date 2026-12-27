import { roll } from "./NumberTicker";
import { useState, type FormEvent } from "react";
import { ChevronRight, Trash2 } from "lucide-react";
import { dateLabel, monthLabel } from "../lib/calendar";
import { parseDateKey, type DutyShift, type SalarySettings } from "../lib/duty";
import { payEstimate } from "../lib/payroll";
import {
  daysInMonth, money, offsetMonth, parseAmount, validMonth,
  type Currency, type SalaryPayment
} from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";
import { Dialog } from "./CalendarParts";

export const periodName = (month: string) => monthLabel(parseDateKey(month + "-01"));
const decimal = (amount: number) => (amount / 100).toFixed(2);

interface PayrollProps {
  book: ExpenseBook;
  shifts: DutyShift[];
  salary: SalarySettings;
  onClose: () => void;
  onSaved: (date: string) => void;
  initial?: string;
}

export function SalaryHistory({ book, shifts, salary, onClose, onSaved, initial }: PayrollProps) {
  const [month, setMonth] = useState(initial ?? offsetMonth(book.month, -1));
  const original = book.payments.find(payment => payment.workMonth === month);
  const snapshot = original ?? payEstimate(month,shifts,salary);
  return (
    <Dialog title="Salary history" panel onClose={() => { if (!book.busy) onClose(); }}>
      <div className="pay-history">
        <label className="form-field">Work month
          <input type="month" value={month} min="1000-01" max="9999-11" disabled={book.busy}
            onChange={e => { if (validMonth(e.target.value) && e.target.value <= "9999-11") setMonth(e.target.value); }} />
        </label>
        <PaymentForm key={month} book={book} month={month} original={original} snapshot={snapshot}
          onSaved={onSaved} onClose={onClose} />
        <section className="payment-list" aria-label="Payment history">
          <h3>Payment history</h3>
          {!book.payments.length && <small>No salary recorded yet.</small>}
          {book.payments.map(p => (
            <button key={p.id} disabled={book.busy} aria-pressed={month === p.workMonth}
              onClick={e => {
                setMonth(p.workMonth);
                e.currentTarget.closest("dialog")?.scrollTo({top:0});
              }}>
              <span>{periodName(p.workMonth)}
                <small>{p.automatic && "Auto · "}{p.date > book.today ? "Scheduled" : "Paid"} · {dateLabel(parseDateKey(p.date), {dateStyle:"medium"})}</small>
              </span>
              <b>{roll(money(p.amount))}</b><ChevronRight size={15} />
            </button>
          ))}
        </section>
      </div>
    </Dialog>
  );
}

interface PaymentProps {
  book: ExpenseBook;
  month: string;
  snapshot: Pick<SalaryPayment, "base" | "night" | "overtime">;
  original?: SalaryPayment;
  onSaved: (date: string) => void;
  onClose: () => void;
}

function PaymentForm({ book, month, snapshot, original, onSaved, onClose }: PaymentProps) {
  const payMonth = offsetMonth(month, 1);
  const { base, night, overtime } = snapshot;
  const estimate = base + night + overtime;
  const [amount, setAmount] = useState(original || estimate ? decimal(original?.amount ?? estimate) : "");
  const [date, setDate] = useState(original?.date ?? payMonth + "-25");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const scheduled = date > book.today;
  const skipped = book.skipped?.find(s=>s.id==="salary:"+month);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (book.busy || confirm) return;
    const value = parseAmount(amount);
    if (!value) return setError("Enter the salary received in SAR, with up to two decimals.");
    if (date.slice(0,7) !== payMonth) return setError("Choose a date in " + periodName(payMonth) + ".");
    try {
      await book.commit({action:"save", entry:{
        kind:"salary", currency:"SAR", workMonth:month, date, amount:value,
        id:"salary:" + month, revision: original?.revision ?? skipped?.revision ?? 0, base, night, overtime
      }});
      onSaved(date);
    } catch (e) { setError((e as Error).message); }
  }
  async function remove() {
    if (!original || book.busy) return;
    try {
      await book.removePayment(original);
      onClose();
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <form className="payment-form" onSubmit={save}>
      {original?.automatic && <small>Auto · Pay summary for {periodName(month)}. Save the actual date or amount here to replace this payment.</small>}
      {skipped && <small>Automatic pay skipped for this month. Save a payment to add it back.</small>}
      <div className="pay-slip">
        <div><span>Salary</span><b>{roll(money(base))}</b></div>
        <div><span>Overtime</span><b>{roll(money(overtime))}</b></div>
        <div><span>Night differential</span><b>{roll(money(night))}</b></div>
        <div><span>{original ? "Original estimate" : "Estimated pay"}</span><b>{roll(money(estimate))}</b></div>
      </div>
      <label className="form-field">Payment date
        <input type="date" required value={date} min={payMonth + "-01"} max={payMonth + "-" + daysInMonth(payMonth)}
          onChange={e => setDate(e.target.value)} />
      </label>
      <div className="pay-days" role="group" aria-label="Common pay dates">
        {[25,26,27].map(day => {
          const key = payMonth + "-" + day;
          return <button key={day} type="button" aria-pressed={date === key} onClick={() => setDate(key)}>
            {dateLabel(parseDateKey(key), {month:"short", day:"numeric"})}
          </button>;
        })}
      </div>
      <label className="form-field"><span>Amount received ({roll("SAR")})</span>
        <input inputMode="decimal" value={amount} required onChange={e => setAmount(e.target.value)} />
        <small>{scheduled ? "Scheduled. Your available balance will change on the payment date."
          : "Use the actual deposit, including overtime and night pay."}</small>
      </label>
      {error && <p className="ledger-error" role="alert">{error}</p>}
      {confirm ? <>
        <p role="alert">Remove this payment and recalculate later balances? Automatic pay will skip this month.</p>
        <div className="duty-modal-actions">
          <button type="button" className="secondary-button" onClick={() => setConfirm(false)}>Cancel</button>
          <button type="button" className="delete-button" disabled={book.busy} onClick={remove}>Confirm removal</button>
        </div>
      </> : <div className="payment-actions">
        {original && <button className="delete-button" type="button" disabled={book.busy}
          onClick={() => setConfirm(true)}><Trash2 size={15} />Remove</button>}
        <button className="primary-button" disabled={book.busy}>{book.busy ? "Saving…" :
          original ? "Update payment" : scheduled ? "Schedule payment" : "Confirm payment"}</button>
      </div>}
    </form>
  );
}

export function OpeningEditor({book, currency, onClose}: {
  book: ExpenseBook; currency: Currency; onClose: () => void;
}) {
  const initial = book.openings.find(e => e.currency === currency);
  const [amount, setAmount] = useState(decimal(initial?.amount ?? 0));
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = parseAmount(amount);
    if (value === null) return setError("Enter a non-negative amount with up to two decimals.");
    try {
      await book.commit({action:"save", entry:{
        kind:"opening", currency, id:"opening:" + currency, amount:value, revision:initial?.revision ?? 0
      }});
      onClose();
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <Dialog title={currency + " starting balance"} onClose={() => { if (!book.busy) onClose(); }}>
      <form className="pay-history" onSubmit={save}>
        <label className="form-field"><span>Starting balance ({roll(currency)})</span>
          <input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} required />
          <small>Money held before your first transaction. This applies once across all months.
            Exclude salaries and transfers already recorded.</small>
        </label>
        {error && <p className="ledger-error" role="alert">{error}</p>}
        <button className="primary-button" disabled={book.busy}>{book.busy ? "Saving…" : "Save starting balance"}</button>
      </form>
    </Dialog>
  );
}
