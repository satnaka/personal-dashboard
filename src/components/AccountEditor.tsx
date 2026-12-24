import { useState, type FormEvent } from "react";
import { CURRENCIES, money, parseAmount, type Account, type Adjustment, type Currency } from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";
import { Dialog } from "./CalendarParts";
import { movement, type InvestmentValue } from "../lib/market";
import { PriceMove } from "./MarketSummary";

type Mode = "currencies" | "balance" | Adjustment;
export function AccountEditor({mode,book,account,close,investment}: {
  investment?:InvestmentValue;
  mode:Mode; book:ExpenseBook; account:Account; close:()=>void;
}) {
  const [error,setError] = useState("");
  const [units,setUnits] = useState<Currency[]>(book.currencies);
  const [value,setValue] = useState((account.balance/100).toFixed(2));
  const [id] = useState(()=> "adjustment:"+crypto.randomUUID());
  const unit = account.currency;
  const typed = value.trim();
  const minor = parseAmount(typed.replace(/^-/,""));
  const delta = minor === null ? null : (typed.startsWith("-") ? -minor : minor)-account.balance;
  const currentMonth = book.month === book.today.slice(0,7);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!book.ready || book.busy) return;
    try {
      if (mode === "currencies") {
        if (!units.length) return setError("Keep at least one currency visible.");
        await book.saveView(CURRENCIES.filter(c=>units.includes(c)));
      } else if (mode === "balance") {
        if (!currentMonth || delta === null) return setError("Enter today's balance with up to two decimals.");
        if (delta) await book.commit({action:"save",entry:{id,kind:"adjustment",revision:0,
          currency:unit,date:book.today,amount:delta}});
      } else {
        await book.commit({action:"remove",id:mode.id,revision:mode.revision});
      }
      close();
    } catch(err) {setError((err as Error).message);}
  }
  return <Dialog title={mode==="currencies" ? "Visible currencies" : mode==="balance" ? "Set available balance" : "Balance adjustment"}
    onClose={()=>{if (!book.busy) close();}}>
    <form className="transaction-form" onSubmit={save}>
      {mode === "currencies" ? <>
        <small>Choose accounts for Expenses and the calendar. Hidden accounts keep their full history.</small>
        {CURRENCIES.map(c=><label className="night-check" key={c}>
          <input type="checkbox" checked={units.includes(c)}
            onChange={e=>setUnits(e.target.checked ? [...units,c] : units.filter(v=>v!==c))} />
          <strong>{c}</strong>
        </label>)}
        <button className="primary-button" disabled={book.busy || !units.length}>Save currencies</button>
      </> : mode==="balance" ? <>
        {investment?.value != null && <div className="market-preview" data-direction={movement(investment)}>
          <small>Available balance · Cash + crypto</small>
          <strong>{money(account.balance + investment.value,unit)}</strong>
          <PriceMove investment={investment}/>
          <small>Enter cash only. Crypto worth {money(investment.value,unit)} is added separately.</small>
        </div>}
        <label className="form-field">Available now ({unit})
          <input required inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)}/>
        </label>
        <div className="remit-note" aria-live="polite">
          <span>Recorded balance: {money(account.balance,unit)}</span>
          <strong>Adjustment: {delta===null ? "—" : money(delta,unit)}</strong>
          <small>Only the difference is posted today, {book.today}. No change to salary or spending.</small>
        </div>
        <button className="primary-button" disabled={book.busy || !currentMonth}>Save balance</button>
      </> : <>
        <strong>{money(mode.amount,mode.currency)} · {mode.date}</strong>
        <small>Remove this adjustment to recalculate balances from that date.</small>
        <button className="delete-button" disabled={book.busy}>Remove adjustment</button>
      </>}
      {error && <p className="ledger-error" role="alert">{error}</p>}
    </form>
  </Dialog>;
}
