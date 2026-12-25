import { roll } from "./NumberTicker";
import { useState } from "react";
import { ArrowLeft, Eye, EyeOff, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { dateLabel } from "../lib/calendar";
import { parseDateKey } from "../lib/duty";
import { money, type Currency, type Expense, type Sale, type Trade } from "../lib/expenses";
import { dollars, holdings, quantity, usdCost } from "../lib/holdings";
import { blankSettings, simulate } from "../lib/investment";
import type { ExpenseBook } from "../lib/useExpenses";
import { TransactionEditor } from "./TransactionEditor";
import { masked } from "./ExpenseOverview";
import { InvestmentSettingsEditor } from "./InvestmentSettingsEditor";
import { InvestmentPlan } from "./InvestmentPlan";
import type { Market } from "../lib/market";
import { SaleEditor } from "./SaleEditor";
import { netUsd, symbol, unitText, type Result } from "../lib/trades";
import { PortfolioTable } from "./PortfolioTable";

interface Props {
  market: Market;
  book: ExpenseBook;
  currency: Currency;
  focus: string;
  hidden: boolean;
  toggle: () => void;
  back: () => void;
}

export function InvestmentDashboard({book,currency,focus,back,hidden,toggle,market}: Props) {
  const [view,setView] = useState("Portfolio");
  const [selected,setSelected] = useState(focus);
  const [editing,setEditing] = useState<Expense | string | null>(null);
  const [sale,setSale] = useState<Sale | "new" | null>(null);
  const [options,setOptions] = useState(false);
  const [filter,setFilter] = useState("");
  const settings = book.settings ?? blankSettings();
  const projection = simulate(settings);
  const entries = book.investments;
  const summary = holdings(entries,settings,book.today,market.quotes);
  const detail = entries.find(e => e.id === selected);
  const mask = (text: string, animate=true) => hidden ? masked : animate ? roll(text) : text;
  const visibility = hidden ? "Reveal amounts" : "Mask amounts";
  const showSettings = () => setOptions(true);
  const list = entries.filter(e => !filter || symbol(e.investment!.asset) === filter);
  return <main className="expenses investments">
    <div className="expenses-inner">
      <header className="expenses-nav">
        <button className="calendar-return" onClick={back}><ArrowLeft size={17} />Expenses</button>
        <button className="icon" aria-label={visibility} title={visibility} onClick={toggle}>{hidden ? <EyeOff/> : <Eye/>}</button>
        <button className="secondary-button" onClick={showSettings}><SlidersHorizontal size={15}/>Prices &amp; plan</button>
      </header>
      <div className="investment-heading">
        <h1>Investments</h1>
        {(view !== "Portfolio") && <button className="primary-button" onClick={() => setEditing("")}><Plus size={16}/>Record investment</button>}
      </div>
      <nav className="invest-tabs" aria-label="Investment views">
        {["Portfolio","DCA plan","ASB"].map(tab =>
          <button key={tab} aria-pressed={view === tab} onClick={() => setView(tab)}>{tab}</button>)}
      </nav>
      {view === "Portfolio" ? <>
        {detail && <PurchaseDetail entry={detail} mask={mask} result={summary.sales.get(detail.id)} edit={() => detail.kind==="sale" ? setSale(detail) : setEditing(detail)} close={() => setSelected("")}/>}
        <PortfolioTable book={summary} hidden={hidden} market={market} sell={()=>setSale("new")}
          prices={showSettings} add={asset => setEditing(asset ?? "")} log={asset=>{setFilter(asset); document.getElementById("purchase-log")?.scrollIntoView();}} />
        {summary.cashOnly > 0 && <p>{roll(summary.cashOnly)} amount-only entries have no units to sell.</p>}
        {summary.scheduled > 0 && <p>Scheduled trades ({roll(summary.scheduled)}) count from their recorded date.</p>}
        <section className="purchase-list" id="purchase-log">
          <header><h2>Trade log</h2>
            <select aria-label="Filter by asset" value={filter} onChange={e=>setFilter(e.target.value)}>
              <option value="">All assets</option>
              {Array.from(new Set(entries.map(e=>symbol(e.investment!.asset)))).map(a=><option key={a}>{a}</option>)}
            </select>
          </header>
          {!list.length && <p>No trades to show.</p>}
          {list.map(e=>{
            const {asset,fill} = e.investment!;
            const sold = e.kind==="sale";
            const result = summary.sales.get(e.id);
            return <button key={e.id} className="purchase-row" aria-pressed={e.id === selected}
              onClick={() => { setSelected(e.id); document.documentElement.scrollTop = 0; }}>
              <span><b>{sold?"Sell":"Buy"} · {asset}</b><small>{dateLabel(parseDateKey(e.date),{dateStyle:"medium"})}{e.date>book.today && " · Scheduled"}</small></span>
              <span>{e.title}<small>{e.method}</small></span>
              <span>{fill ? mask(quantity(+fill.units)+" units") : "Amount only"}
                <small>{fill && mask("@ "+dollars(+fill.price,12))}</small></span>
              <span><b className={sold&&!hidden?"gain":""}>{mask((sold?"+ ":"− ")+money(e.amount,e.currency))}</b>
                <small>{result ? mask("Realised P/L · "+money(result.cashProfit,e.currency)) : fill && mask(dollars(usdCost(fill)))}</small></span>
            </button>;
          })}
        </section>
      </> : hidden ? <p className="investment-empty">Reveal amounts to see your plan.</p>
        : projection ? <InvestmentPlan plan={settings.plan!} data={projection} asb={view === "ASB"} edit={showSettings} />
        : <section className="investment-empty"><h2>Build a DCA plan</h2>
          <p>Set monthly contributions and compare three price paths. Plans never debit your account.</p>
          <button className="secondary-button" onClick={showSettings}>Set up plan</button></section>}
      {editing !== null && <TransactionEditor kind="expense" purchase original={typeof editing === "string" ? undefined : editing}
        initialAsset={typeof editing === "string" ? editing : undefined}
        currency={currency} book={book} date={book.today}
        onClose={() => { setEditing(null); setFilter(""); }}
        onSaved={entry => {
          setEditing(null); setView("Portfolio"); setSelected(entry.id); setFilter(""); document.documentElement.scrollTop = 0;
        }} />}
      {sale && <SaleEditor original={sale==="new" ? undefined : sale} currency={currency} book={book} market={market}
        close={()=>setSale(null)} saved={id=>{setSale(null);setSelected(id);setFilter("");document.documentElement.scrollTop=0;}}/>}
      {options && <InvestmentSettingsEditor book={book} settings={settings} onClose={() => setOptions(false)} />}
    </div>
  </main>;
}

type Mask = (text: string, animate?:boolean) => React.ReactNode;
function PurchaseDetail({entry,mask,edit,close,result}: {entry:Trade;result?:Result;mask:Mask;edit:()=>void;close:()=>void}) {
  const {asset,fill} = entry.investment!;
  return <section className="purchase-detail" aria-label="Selected investment">
    <header>
      <h2>{entry.kind==="sale"?"Sell":"Buy"} · {asset} · {dateLabel(parseDateKey(entry.date),{dateStyle:"medium"})}</h2>
      <button className="secondary-button" onClick={edit}><Pencil size={13}/>Edit</button>
      <button onClick={close}>Close</button>
    </header>
    <dl>
      <div><dt>{entry.kind==="sale"?"Account credit · IN":"Account debit"}</dt><dd>{mask(money(entry.amount,entry.currency))}</dd></div>
      {fill && <>
        <div><dt>Quantity</dt><dd>{mask(quantity(+fill.units))}</dd></div>
        <div><dt>Unit price</dt><dd>{mask(dollars(+fill.price,12))}</dd></div>
        <div><dt>Before fees</dt><dd>{mask(dollars(+fill.price * +fill.units))}</dd></div>
        <div><dt>Fee</dt><dd>{mask(dollars(+fill.fee,12))}</dd></div>
        {entry.kind==="sale" ? <>
          <div><dt>Net after fee</dt><dd>{mask(dollars(netUsd(fill),8))}</dd></div>
          {result && <>
            <div><dt>Cost of units sold</dt><dd>{mask(money(result.cashCost,entry.currency))}</dd></div>
            <div><dt>Realised P/L</dt><dd>{mask(money(result.cashProfit,entry.currency))}</dd></div>
            <div><dt>Realised P/L · USD</dt><dd>{mask(dollars(result.profit))}</dd></div>
            <div><dt>Units left after sale</dt><dd>{mask(unitText(result.after))}</dd></div>
          </>}
        </> : <>
        <div><dt>Cost incl. fee</dt><dd>{mask(dollars(usdCost(fill)))}</dd></div>
        <div><dt>Effective unit cost</dt><dd>{mask(dollars(usdCost(fill)/+fill.units,12))}</dd></div>
        </>}
        <div><dt>{roll(entry.currency)} per USD</dt><dd>{mask(fill.fx)}</dd></div>
      </>}
    </dl>
    <small>{mask([entry.title,entry.method,entry.reference,entry.notes].filter(Boolean).join(" · "),false)}</small>
  </section>;
}
