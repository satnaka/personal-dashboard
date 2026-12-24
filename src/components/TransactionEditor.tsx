import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import {
  CATEGORIES, CURRENCIES, METHODS, money, parseAmount, validEntry,
  type Category, type Currency, type Destination, type Transaction
} from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";
import { Dialog } from "./CalendarParts";

export interface EditorState {
  kind: Transaction["kind"];
  original?: Transaction;
}

interface Props extends EditorState {
  book: ExpenseBook;
  currency: Currency;
  date: string;
  onClose: () => void;
  onSaved: (entry: Transaction) => void;
}

const decimal = (value?: number) => value == null ? "" : (value / 100).toFixed(2);

export function TransactionEditor({ kind, original, currency, date, book, onClose, onSaved }: Props) {
  const transfer = kind === "transfer";
  const sent = original?.kind === "transfer" ? original : undefined;
  const expense = original?.kind === "expense" ? original : undefined;
  const [id] = useState(() => original?.id ?? crypto.randomUUID());
  const [unit, setUnit] = useState(expense?.currency ?? currency);
  const [to, setTo] = useState<Destination>(sent?.destination ?? (currency === "PHP" ? "PHP" : "MYR"));
  const [start, setStart] = useState(original?.date ?? date);
  const [amount, setAmount] = useState(decimal(original?.amount));
  const [fee, setFee] = useState(decimal(sent?.fee));
  const [received, setReceived] = useState(decimal(sent?.received));
  const [monthly, setMonthly] = useState(expense?.monthly ?? false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const minor = parseAmount(amount);
  const cost = parseAmount(fee.trim() || "0");
  const credit = parseAmount(received);

  async function remove() {
    if (!original) return;
    try {
      await book.commit({ action: "remove", id, revision: original.revision });
      onClose();
    } catch (e) { setError((e as Error).message); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirm || book.busy) return;
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "").trim();
    if (!minor || (transfer && (!credit || cost === null))) {
      setError("Use positive amounts with up to 8 digits and 2 decimals. A fee can be zero.");
      return;
    }
    const common = {
      id, revision: original?.revision ?? 0, date: start, title: read("title"), amount: minor,
      method: read("method") as Transaction["method"], reference: read("reference"), notes: read("notes")
    };
    const entry: Transaction = transfer
      ? { ...common, kind: "transfer", currency: "SAR", destination: to, received: credit!, fee: cost! }
      : { ...common, kind: "expense", currency: unit, category: read("category") as Category,
          monthly, until: monthly ? read("until") : "" };
    if (!validEntry(entry)) {
      setError("Check the name and dates, including the last month of a recurring bill.");
      return;
    }
    try {
      await book.commit({ action: "save", entry });
      onSaved(entry);
    } catch (e) { setError((e as Error).message); }
  }

  const label = (original ? "Edit " : transfer ? "Record " : "Add ") +
    (expense?.monthly ? "monthly series" : kind);

  return (
    <Dialog title={label} onClose={() => { if (!book.busy) onClose(); }}>
      <form className="transaction-form" onSubmit={save}>
        <div className="form-grid">
          <label className="form-field">{transfer ? "Sent (SAR)" : "Amount"}
            <input required inputMode="decimal" placeholder="0.00" value={amount}
              onChange={e => setAmount(e.target.value)} />
          </label>
          {transfer ? (
            <label className="form-field">Fee (SAR)
              <input inputMode="decimal" placeholder="0.00" value={fee} onChange={e => setFee(e.target.value)} />
            </label>
          ) : (
            <label className="form-field">Currency
              <select value={unit} onChange={e => setUnit(e.target.value as Currency)}>
                {CURRENCIES.map(c => <option key={c}>{c}</option>)}
              </select>
            </label>
          )}
          {transfer && <>
            <label className="form-field">Amount received
              <input required inputMode="decimal" placeholder="0.00" value={received}
                onChange={e => setReceived(e.target.value)} />
            </label>
            <label className="form-field">Received in
              <select value={to} onChange={e => setTo(e.target.value as Destination)}>
                <option>MYR</option><option>PHP</option>
              </select>
            </label>
          </>}
        </div>
        {transfer && <div className="remit-note" aria-live="polite">
          <strong>{minor && cost !== null ? money(minor + cost) + " deducted from pay" : "Transfer record only"}</strong>
          <small>{minor && credit ? "1 SAR = " + (credit / minor).toFixed(4) + " " + to + " before fees. " : ""}
            No money will be sent.</small>
        </div>}
        <label className="form-field">{transfer ? "Recipient" : "Name or merchant"}
          <input name="title" required maxLength={100} defaultValue={original?.title}
            placeholder={transfer ? "Family, savings account…" : "Lunch, rent, groceries…"} />
        </label>
        <div className="form-grid">
          <label className="form-field">{monthly ? "First date" : "Date"}
            <input type="date" min="1000-01-01" max="9999-12-31" required value={start} onChange={e => setStart(e.target.value)} />
          </label>
          {!transfer && <label className="form-field">Category
            <select name="category" defaultValue={expense?.category}>
              {CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>}
          <label className="form-field">Payment method
            <select name="method" defaultValue={original?.method ?? (transfer ? "Bank" : "Card")}>
              {METHODS.map(m => <option key={m}>{m}</option>)}
            </select>
          </label>
          <label className="form-field">Reference
            <input name="reference" maxLength={80} placeholder="Optional" defaultValue={original?.reference} />
          </label>
        </div>
        {!transfer && <>
          <label className="night-check">
            <input type="checkbox" checked={monthly} onChange={e => setMonthly(e.target.checked)} />
            <strong>Repeat monthly</strong>
          </label>
          {monthly && <label className="form-field">Last month (optional)
            <input type="month" name="until" min={start.slice(0,7)} defaultValue={expense?.until} />
            <small>Leave blank to continue indefinitely. Shorter months use their last day.</small>
          </label>}
          {expense?.monthly && <small>Changes apply to the whole series. Set a last month to stop future bills without deleting history.</small>}
        </>}
        <label className="form-field">Notes
          <textarea name="notes" maxLength={600} defaultValue={original?.notes} placeholder="Optional details" />
        </label>
        {error && <p className="ledger-error" role="alert">{error}</p>}
        {confirm && <p role="alert">{expense?.monthly ? "Delete this entire series, including past months?" :
          transfer ? "Remove both sides of this transfer and restore the pay balance?" : "Delete this expense?"}</p>}
        <div className="duty-modal-actions">
          {original && <button className="delete-button" type="button" disabled={book.busy}
            onClick={() => confirm ? remove() : setConfirm(true)}>
            <Trash2 size={15} />{confirm ? "Confirm delete" : expense?.monthly ? "Delete series" : "Delete"}
          </button>}
          <span />
          <button className="secondary-button" type="button" disabled={book.busy}
            onClick={() => confirm ? setConfirm(false) : onClose()}>Cancel</button>
          {!confirm && <button className="primary-button" disabled={book.busy}>
            {book.busy ? "Saving…" : original ? "Save changes" : "Save " + kind}
          </button>}
        </div>
      </form>
    </Dialog>
  );
}
