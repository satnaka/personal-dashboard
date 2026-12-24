import { useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Eye, EyeOff, Plus, RotateCw, Wallet } from "lucide-react";
import { monthLabel, moveDate } from "../lib/calendar";
import { parseDateKey, toDateKey } from "../lib/duty";
import { account, afterTransfers, CURRENCIES, money, type Currency, type Transaction } from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";
import { CurrencyAccounts, masked, SpendingChart } from "./ExpenseOverview";
import { TransactionHistory } from "./TransactionHistory";
import { TransactionEditor, type EditorState } from "./TransactionEditor";

interface Props {
  initial: { currency: Currency; day?: string };
  selected: Date;
  setSelected: (day: Date) => void;
  book: ExpenseBook;
  pay: number;
  onPay: () => void;
  onBack: () => void;
}

export function Expenses({ initial, selected, setSelected, book, pay, onPay, onBack }: Props) {
  const [currency, setCurrency] = useState(initial.currency);
  const [day, setDay] = useState(initial.day ?? "");
  const [hidden, setHidden] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const month = toDateKey(selected).slice(0,7);
  const accounts = useMemo(() => CURRENCIES.map(unit => account(book.rows, unit)), [book.rows]);
  const active = accounts.find(a => a.currency === currency)!;
  const balance = currency === "SAR" ? afterTransfers(pay, book.sar) - active.spent : active.net;
  const maskLabel = hidden ? "Reveal amounts" : "Mask amounts";
  const add = () => setEditor({kind: "expense"});
  function changeMonth(date: Date) {
    setSelected(date);
    setDay("");
  }

  function saved(entry: Transaction) {
    const date = entry.kind === "expense" && entry.monthly && entry.date.slice(0, 7) <= month
      && (!entry.until || entry.until >= month) ? selected : parseDateKey(entry.date);
    setEditor(null);
    setCurrency(entry.kind === "transfer" && currency !== "SAR" ? entry.destination : entry.currency);
    changeMonth(date);
  }

  return (
    <main className="expenses" data-currency={currency}>
      <div className="expenses-inner">
        <header className="expenses-nav">
          <button className="calendar-return" onClick={onBack}><ArrowLeft size={17} />Calendar</button>
          <button className="icon" aria-label="Refresh expenses" title="Refresh expenses"
            disabled={book.busy} onClick={book.reload}><RotateCw /></button>
          <button className="icon" title={maskLabel} aria-label={maskLabel}
            onClick={() => setHidden(!hidden)}>{hidden ? <EyeOff /> : <Eye />}</button>
          <button className="secondary-button" onClick={onPay}><Wallet size={15} />Pay summary</button>
        </header>
        <div className="expense-heading">
          <h1>Expenses</h1>
          <div className="expense-month">
            <button className="icon" aria-label="Previous month"
              onClick={() => changeMonth(moveDate(selected, "Month", -1))}><ChevronLeft /></button>
            <button aria-label="This month" title="This month" aria-live="polite"
              onClick={() => changeMonth(new Date())}>{monthLabel(selected)}</button>
            <button className="icon" aria-label="Next month"
              onClick={() => changeMonth(moveDate(selected, "Month", 1))}><ChevronRight /></button>
          </div>
          <div className="expense-actions">
            <button className="secondary-button" onClick={() => setEditor({kind: "transfer"})}
              disabled={!book.ready}><ArrowUpRight size={17} />Record transfer</button>
            <button className="primary-button" disabled={!book.ready} onClick={add}><Plus size={17} />Add expense</button>
          </div>
        </div>
        {book.error && <div role="alert" className="expense-error">
          {book.error} <button className="secondary-button" onClick={book.reload}>Retry</button>
        </div>}
        {!book.ready && !book.error && <p role="status">Loading expenses…</p>}
        {book.ready && <>
          <CurrencyAccounts accounts={accounts} currency={currency} month={month} hidden={hidden}
            choose={unit => { setCurrency(unit); setDay(""); }} />
          <div className="ledger-columns">
            <div>
              <div className="expense-balance">
                <div><small>{currency === "SAR" ? "Pay after transfers" : "Received from SAR"}</small>
                  <strong>{hidden ? masked : money(currency === "SAR" ?
                    afterTransfers(pay, book.sar) : active.received, currency)}</strong></div>
                <div><small>{currency === "SAR" ? "Left after expenses" : "Monthly net"}</small>
                  <strong>{hidden ? masked : money(balance, currency)}</strong></div>
              </div>
              <SpendingChart account={active} month={month} hidden={hidden} day={day}
                chooseDay={key => { setDay(key); if (key) setSelected(parseDateKey(key)); }} />
              <label className="night-check">
                <input type="checkbox" disabled={book.busy} checked={book.visible} onChange={book.toggle} />
                Show expenses on calendar
              </label>
            </div>
            <TransactionHistory key={currency + month + day} account={active} hidden={hidden} day={day}
              clearDay={() => setDay("")} add={add}
              edit={original => setEditor({ kind: original.kind, original })} />
          </div>
        </>}
        {editor && <TransactionEditor {...editor} date={day || toDateKey(selected)} currency={currency}
          book={book} onClose={() => setEditor(null)} onSaved={saved} />}
      </div>
    </main>
  );
}
