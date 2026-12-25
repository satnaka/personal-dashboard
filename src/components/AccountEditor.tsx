import { roll } from "./NumberTicker";
import { useState, type FormEvent } from "react";
import { CURRENCIES, daysInMonth, money, offsetMonth, parseAmount, type Account, type Adjustment, type Currency } from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";
import { Dialog } from "./CalendarParts";
import { movement, type InvestmentValue } from "../lib/market";
import { PriceMove } from "./MarketSummary";
import { periodName } from "./SalaryHistory";

type Mode = "currencies" | "balance" | Adjustment;
export function AccountEditor({mode,book,account,close,investment}: {
  investment?:InvestmentValue;
  mode:Mode; book:ExpenseBook; account:Account; close:()=>void;
}) {
  const [error,setError] = useState("");
  const [units,setUnits] = useState<Currency[]>(book.currencies);
  const [value,setValue] = useState<string | null>(null);
  const [include,setInclude] = useState(account.includePrevious);
  const [id] = useState(()=> "adjustment:"+crypto.randomUUID());
  const unit = account.currency;
  const basis = account.net + (include ? account.previousBalance : 0);
  const input = value ?? (basis/100).toFixed(2);
  const typed = input.trim();
  const minor = parseAmount(typed.replace(/^-/,""));
  const target = value === null ? basis : minor === null ? null : typed.startsWith("-") ? -minor : minor;
  const delta = target === null ? null : target-basis;
  const period = book.month.localeCompare(book.today.slice(0,7));
  const date = period === 0 ? book.today : book.month+"-"+daysInMonth(book.month);
  const label = period === 0 ? "available" : period < 0 ? "closing" : "projected";
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!book.ready || book.busy) return;
    try {
      if (mode === "currencies") {
        if (!units.length) return setError("Keep at least one currency visible.");
        await book.saveView(CURRENCIES.filter(c=>units.includes(c)));
      } else if (mode === "balance") {
        if (delta === null) return setError("Enter a balance with up to 8 digits and 2 decimals.");
        if (delta || include !== account.includePrevious) {
          await book.commit({action:"save", entry:{kind:"carry",id:"carry:"+unit+":"+book.month,
            currency:unit,month:book.month,includePrevious:include,revision:account.rule?.revision ?? 0},
            adjustment:delta ? {id,kind:"adjustment",revision:0,currency:unit,date,amount:delta} : undefined});
        }
      } else {
        await book.commit({action:"remove",id:mode.id,revision:mode.revision});
      }
      close();
    } catch(err) {setError((err as Error).message);}
  }
  return <Dialog title={mode==="currencies" ? "Visible currencies" : mode==="balance" ? "Set "+label+" balance" : "Balance adjustment"}
    onClose={()=>{if (!book.busy) close();}}>
    <form className="transaction-form" onSubmit={save}>
      {mode === "currencies" ? <>
        <small>Choose accounts for Expenses and the calendar. Hidden accounts keep their full history.</small>
        {CURRENCIES.map(c=><label className="night-check" key={c}>
          <input type="checkbox" checked={units.includes(c)}
            onChange={e=>setUnits(e.target.checked ? [...units,c] : units.filter(v=>v!==c))} />
          <strong>{roll(c)}</strong>
        </label>)}
        <button className="primary-button" disabled={book.busy || !units.length}>Save currencies</button>
      </> : mode==="balance" ? <>
        {investment?.value != null && <div className="market-preview" data-direction={movement(investment)}>
          <small>Available balance · Cash + crypto</small>
          <strong>{target === null ? "—" : roll(money(target + investment.value,unit))}</strong>
          <PriceMove investment={investment}/>
          <small>Enter cash only. Crypto worth {roll(money(investment.value,unit))} is added separately.</small>
        </div>}
        <div className="market-controls carry-toggle">
          <label>
            <input type="checkbox" role="switch" checked={include} disabled={book.busy}
              onChange={e=>setInclude(e.target.checked)} />
            Include last month's balance
          </label>
          <small>{periodName(offsetMonth(book.month,-1))} · {roll(money(account.previousBalance,unit))}</small>
        </div>
        <label className="form-field"><span>{period===0 ? "Available now" : "Cash on "+date} ({roll(unit)})</span>
          <input required inputMode="decimal" value={input} onChange={e=>setValue(e.target.value)}/>
        </label>
        <div className="remit-note" aria-live="polite">
          <span>Cash before adjustment: {roll(money(basis,unit))}</span>
          <strong>Adjustment: {delta===null ? "—" : roll(money(delta,unit))}</strong>
          <small>{delta ? "Only the difference is posted on "+date+"." : "No cash adjustment."} Salary and expenses stay unchanged.</small>
        </div>
        <button className="primary-button" disabled={book.busy}>Save balance</button>
      </> : <>
        <strong>{roll(money(mode.amount,mode.currency))} · {mode.date}</strong>
        <small>Remove this adjustment to recalculate balances from that date.</small>
        <button className="delete-button" disabled={book.busy}>Remove adjustment</button>
      </>}
      {error && <p className="ledger-error" role="alert">{error}</p>}
    </form>
  </Dialog>;
}
