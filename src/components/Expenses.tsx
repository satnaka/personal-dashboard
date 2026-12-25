import { roll } from "./NumberTicker";
import { useLayoutEffect, useState } from "react";
import { ArrowDownLeft, ArrowLeft, Send, ChevronLeft, ChevronRight, Eye, EyeOff, Plus, RotateCw, Wallet } from "lucide-react";
import { dateLabel, monthLabel, moveDate } from "../lib/calendar";
import { parseDateKey, toDateKey } from "../lib/duty";
import { money, offsetMonth, type Adjustment, type Currency, type Transaction } from "../lib/expenses";
import type { ExpenseBook } from "../lib/useExpenses";
import { useMarket } from "../lib/useMarket";
import { accountInvestment, type InvestmentValue } from "../lib/market";
import { MarketSource } from "./MarketSummary";
import { CurrencyAccounts, masked, SpendingChart } from "./ExpenseOverview";
import { TransactionHistory } from "./TransactionHistory";
import { TransactionEditor, type EditorState } from "./TransactionEditor";
import { OpeningEditor, periodName } from "./SalaryHistory";
import { InvestmentDashboard } from "./InvestmentDashboard";
import { LockKeyhole, TrendingUp, SlidersHorizontal } from "lucide-react";
import { AccountEditor } from "./AccountEditor";

export interface ExpenseSelection { currency: Currency; day?: string }

interface Props {
  selection: ExpenseSelection;
  select: (selection: ExpenseSelection) => void;
  selected: Date;
  setSelected: (day: Date) => void;
  book: ExpenseBook;
  onSalary: (workMonth?: string) => void;
  onPay: () => void;
  onBack: () => void;
}

export function Expenses({ selection, select, selected, setSelected, book, onSalary, onPay, onBack }: Props) {
  const currency = book.currencies.includes(selection.currency) ? selection.currency : book.currencies[0];
  const day = selection.currency === currency ? selection.day ?? "" : "";
  const [accountMode,setAccountMode] = useState<Adjustment | "balance" | "currencies" | null>(null);
  const {hidden,setHidden} = book;
  const [editor, setEditor] = useState<EditorState | null>(null);
  const month = toDateKey(selected).slice(0,7);
  const [opening, setOpening] = useState(false);
  const [portfolio, setPortfolio] = useState<string | null>(null);
  useLayoutEffect(() => { document.documentElement.scrollTop = 0; }, [portfolio]);
  const accounts = book.accounts.filter(a=>book.currencies.includes(a.currency));
  const workMonth = offsetMonth(month, -1);
  const payment = book.payments.find(p => p.workMonth === workMonth);
  const period = month.localeCompare(book.today.slice(0, 7));
  const active = accounts.find(a => a.currency === currency)!;
  const include = book.includeInvestments && period === 0;
  const market = useMarket(book.investmentsEnabled && !hidden && (include || portfolio !== null));
  const values = new Map<Currency, InvestmentValue>();
  if (include && !hidden) {
    for (const unit of book.currencies) values.set(unit, accountInvestment(book.investments, unit, book.today, market));
  }
  const investment = values.get(currency);
  const show = (amount: number) => hidden ? masked : roll(money(amount, currency));
  const maskLabel = hidden ? "Reveal amounts" : "Mask amounts";
  const add = () => setEditor({kind: "expense"});
  function changeMonth(date: Date, unit = currency) {
    setSelected(date);
    select({ currency: unit });
  }

  function saved(entry: Transaction) {
    const date = entry.kind === "expense" && entry.monthly && entry.date.slice(0, 7) <= month
      && (!entry.until || entry.until >= month) ? selected : parseDateKey(entry.date);
    setEditor(null);
    changeMonth(date, entry.kind === "transfer" && currency !== "SAR" ? entry.destination : entry.currency);
  }

  if (portfolio !== null && book.investmentsEnabled) return <InvestmentDashboard
    book={book} currency={currency} focus={portfolio} hidden={hidden} toggle={() => setHidden(!hidden)}
    market={market} back={() => setPortfolio(null)} />;
  return (
    <main className="expenses" data-currency={currency}>
      <div className="expenses-inner">
        <header className="expenses-nav">
          <button className="calendar-return" onClick={onBack}><ArrowLeft size={17} />Calendar</button>
          <button className="icon" aria-label="Visible currencies" title="Visible currencies"
            disabled={!book.ready} onClick={()=>setAccountMode("currencies")}><SlidersHorizontal /></button>
          <button className="icon" aria-label="Refresh expenses" title="Refresh expenses"
            disabled={book.busy} onClick={book.reload}><RotateCw /></button>
          <button className="icon" title={maskLabel} aria-label={maskLabel}
            onClick={() => setHidden(!hidden)}>{hidden ? <EyeOff /> : <Eye />}</button>
          <button className="secondary-button" onClick={onPay}><Wallet size={15} />Pay summary</button>
        </header>
        <div className="expense-heading">
          <h1>Expenses</h1>
          <button className="secondary-button portfolio-link" disabled={!book.investmentsEnabled}
            onClick={() => setPortfolio("")} title={book.investmentsEnabled ? "Investment dashboard" : "Access restricted"}>
            {book.investmentsEnabled ? <TrendingUp size={16}/> : <LockKeyhole size={14}/>}Investments
          </button>
          <div className="expense-month">
            <button className="icon" aria-label="Previous month"
              onClick={() => changeMonth(moveDate(selected, "Month", -1))}><ChevronLeft /></button>
            <button aria-label="This month" title="This month" aria-live="polite"
              onClick={() => changeMonth(new Date())}>{monthLabel(selected)}</button>
            <button className="icon" aria-label="Next month"
              onClick={() => changeMonth(moveDate(selected, "Month", 1))}><ChevronRight /></button>
          </div>
          <div className="expense-actions">
            <button className="secondary-button add-credit" onClick={() => setEditor({kind:"credit"})}
              aria-label="Add money in" disabled={!book.ready}><ArrowDownLeft size={17}/>Money in</button>
            <button className="secondary-button" onClick={() => setEditor({kind: "transfer"})}
              aria-label="Record transfer" disabled={!book.ready}><Send size={16} />Transfer</button>
            <button className="primary-button" disabled={!book.ready} onClick={add}><Plus size={17} />Add expense</button>
          </div>
        </div>
        {book.error && <div role="alert" className="expense-error">
          {book.error} <button className="secondary-button" onClick={book.reload}>Retry</button>
        </div>}
        {!book.ready && !book.error && <p role="status">Loading expenses…</p>}
        {book.ready && <>
          {book.investmentsEnabled && period === 0 && <div className="market-controls">
            <label>
              <input type="checkbox" role="switch" checked={include} disabled={book.busy} onChange={book.toggleInvestments}/>
              Include investments
            </label>
            {include && !hidden && <MarketSource market={market}/>}
          </div>}
          <CurrencyAccounts period={period} accounts={accounts} currency={currency} month={month} hidden={hidden} values={values}
            choose={unit => select({ currency: unit })} />
          <div className="ledger-columns">
            <div>
              <section className="balance-sheet" aria-label={currency + " account summary"}>
                <header>
                  <h2>{roll(currency)} statement</h2>
                  <button onClick={() => setOpening(true)}>Starting balance</button>
                </header>
                <div><span>Opening balance{!active.includePrevious && " · Carry off"}</span><b>{show(active.opening)}</b></div>
                {active.adjustment !== 0 && <div><span>Balance adjustments</span><b>{show(active.adjustment)}</b></div>}
                {currency === "SAR" ? <>
                  <div><span>Salary · {periodName(workMonth)}</span>
                    <b>{payment && payment.date > book.today && period <= 0 ?
                      "Due "+dateLabel(parseDateKey(payment.date),{month:"short",day:"numeric"}) :
                      payment ? show(active.paid) : book.skipped?.some(s=>s.id==="salary:"+workMonth) ? "Skipped" : "Not recorded"}</b></div>
                  <div><span>Transfers &amp; fees</span><b>− {show(active.sent + active.fees)}</b></div>
                </> : <div><span>Transfers received</span><b>+ {show(active.received)}</b></div>}
                {active.moneyIn > 0 && <div><span>Other money in</span><b>+ {show(active.moneyIn)}</b></div>}
                {active.saleIncome > 0 && <div><button onClick={() => setPortfolio("")}>Spot sales</button><b>+ {show(active.saleIncome)}</b></div>}
                <div><span>Monthly expenses</span><b>− {show(active.spent - active.invested)}</b></div>
                {active.invested > 0 && <div><button onClick={() => setPortfolio("")}>Investments</button><b>− {show(active.invested)}</b></div>}
                {investment?.value != null && <>
                  <div><span>Available cash</span><b>{show(active.balance)}</b></div>
                  <div><button onClick={() => setPortfolio("")}>Crypto value</button><b>+ {show(investment.value)}</b></div>
                </>}
                <div className="balance-total">
                  <span>{period < 0 ? "Closing balance" : period > 0 ? "Projected balance" :
                    investment?.value != null ? "Cash + crypto" : "Available now"}</span>
                  <b>{show(active.balance + (investment?.value ?? 0))}</b>
                </div>
                {investment?.tracked && investment.value === null &&
                  <small>Cash only · {market.status === "loading" ? "Getting prices…" : "Missing current prices. Retrying automatically."}</small>}
                {!!investment?.excluded && <small>{investment.excluded} excluded · Live values require BTC, ETH or XRP units.</small>}
                {period === 0 && active.balance !== active.projected &&
                  <div><small>Projected month-end cash</small><small>{show(active.projected)}</small></div>}
                <button className="balance-action" onClick={()=>setAccountMode("balance")}>
                  Set {period === 0 ? "available" : period < 0 ? "closing" : "projected"} balance
                </button>
                {currency === "SAR" && <button className="secondary-button" onClick={() => onSalary()}>
                  <Wallet size={15} />{payment ? "Salary history" : "Record salary"}
                </button>}
              </section>
              <SpendingChart account={active} month={month} hidden={hidden} day={day}
                chooseDay={key => { select({ currency, day: key }); if (key) setSelected(parseDateKey(key)); }} />
              <label className="night-check">
                <input type="checkbox" disabled={book.busy} checked={book.visible} onChange={book.toggle} />
                Show expenses on calendar
              </label>
            </div>
            <TransactionHistory key={currency + month + day} account={active} hidden={hidden} day={day} book={book}
              clearDay={() => select({ currency })} add={add}
              edit={original => original.kind === "adjustment" ? setAccountMode(original) :
                original.kind === "salary" ? onSalary(original.workMonth) :
                original.kind === "sale" || (original.kind === "expense" && original.investment) ? setPortfolio(original.id) : setEditor({ kind: original.kind, original })} />
          </div>
        </>}
        {opening && <OpeningEditor book={book} currency={currency} onClose={() => setOpening(false)} />}
        {accountMode && book.ready && <AccountEditor account={active} book={book} mode={accountMode} investment={investment}
          close={()=>setAccountMode(null)}/>}
        {editor && <TransactionEditor {...editor} date={day || toDateKey(selected)} currency={currency}
          book={book} onClose={() => setEditor(null)} onSaved={saved} />}
      </div>
    </main>
  );
}
