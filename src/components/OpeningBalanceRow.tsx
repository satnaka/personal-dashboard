import { useId, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { money, parseBalance, type Account } from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";
import { masked } from "./ExpenseOverview";
import { roll } from "./NumberTicker";

export function OpeningBalanceRow({book,account,summary=false}: {
  book: ExpenseBook; account: Account; summary?: boolean;
}) {
  const Label = summary ? "dt" : "span";
  const Value = summary ? "dd" : "div";
  const source = account.rule?.manualOpening !== undefined ? " · Manual" : account.includePrevious ? "" : " · Carry off";
  return <div className="opening-row">
    <Label>Opening balance{source}</Label>
    <Value>{book.hidden ? masked :
      <OpeningAmount key={book.month+account.currency} account={account} book={book}/>}</Value>
  </div>;
}

function OpeningAmount({book,account}: {book: ExpenseBook; account: Account}) {
  const [draft,setDraft] = useState<string | null>(null);
  const [error,setError] = useState("");
  const errorId = useId();
  const {currency,opening} = account;
  function cancel() {
    setDraft(null);
    setError("");
  }
  async function save(usePrevious=false) {
    if (book.busy || draft === null) return;
    const amount = usePrevious ? "previous" : parseBalance(draft);
    if (amount === null) return setError("Enter up to 8 digits and 2 decimals.");
    if (amount === opening) return cancel();
    try {
      await book.saveOpening(account,amount);
      cancel();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (draft === null) return (
    <button type="button" className="opening-amount" disabled={book.busy} title="Edit opening balance"
      aria-label={"Edit opening balance, "+money(opening,currency)}
      onClick={()=>setDraft((opening/100).toFixed(2))}>
      <Pencil size={12} aria-hidden/><span>{roll(money(opening,currency))}</span>
    </button>
  );

  return <div className="opening-edit" onKeyDown={event=>{
    if (event.key === "Escape") {
      event.preventDefault();
      if (!book.busy) cancel();
    }
  }}>
    <div>
      <input autoFocus inputMode="decimal" aria-label={"Opening balance ("+currency+")"}
        aria-invalid={!!error} aria-describedby={error ? errorId : undefined}
        value={draft} disabled={book.busy} onFocus={e=>e.currentTarget.select()}
        onChange={e=>{setDraft(e.target.value);setError("");}}
        onKeyDown={e=>{
          if (e.key==="Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void save();
          }
        }}/>
      <button type="button" className="icon" aria-label="Save opening balance" title="Save opening balance"
        disabled={book.busy} onClick={()=>save()}><Check size={16}/></button>
      <button type="button" className="icon" aria-label="Cancel opening balance edit" title="Cancel"
        disabled={book.busy} onClick={cancel}><X size={16}/></button>
    </div>
    {error && <small className="ledger-error" id={errorId} role="alert">{error}</small>}
    {!account.includePrevious && <button type="button" disabled={book.busy}
      onClick={()=>save(true)}>Use last month's balance · {roll(money(account.previousBalance,currency))}</button>}
  </div>;
}
