import { useState } from "react";
import { ArrowLeft, Eye, EyeOff, Pencil, Plus, SlidersHorizontal } from "lucide-react";
import { dateLabel } from "../lib/calendar";
import { parseDateKey } from "../lib/duty";
import { money, type Currency, type Expense } from "../lib/expenses";
import { dollars, holdings, quantity, usdCost } from "../lib/holdings";
import { blankSettings, simulate, type InvestmentSettings } from "../lib/investment";
import type { ExpenseBook } from "../lib/useExpenses";
import { TransactionEditor } from "./TransactionEditor";
import { masked } from "./ExpenseOverview";
import { InvestmentSettingsEditor } from "./InvestmentSettingsEditor";
import { InvestmentPlan } from "./InvestmentPlan";
import type { Market } from "../lib/market";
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
  const [options,setOptions] = useState(false);
  const [filter,setFilter] = useState("");
  const settings = book.settings ?? blankSettings();
  const projection = simulate(settings);
  const entries = book.investments;
  const detail = entries.find(e => e.id === selected);
  const mask = (text: string) => hidden ? masked : text;
  const visibility = hidden ? "Reveal amounts" : "Mask amounts";
  const showSettings = () => setOptions(true);
  const list = entries.filter(e => !filter || e.investment?.asset === filter);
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
        {detail && <PurchaseDetail entry={detail} mask={mask} edit={() => setEditing(detail)} close={() => setSelected("")}/>}
        <Portfolio entries={entries} settings={settings} today={book.today} hidden={hidden} market={market}
          prices={showSettings} add={asset => setEditing(asset ?? "")} log={asset=>{setFilter(asset); document.getElementById("purchase-log")?.scrollIntoView();}} />
        <section className="purchase-list" id="purchase-log">
          <header><h2>Purchase log</h2>
            <select aria-label="Filter by asset" value={filter} onChange={e=>setFilter(e.target.value)}>
              <option value="">All assets</option>
              {Array.from(new Set(entries.map(e=>e.investment!.asset))).map(a=><option key={a}>{a}</option>)}
            </select>
          </header>
          {!list.length && <p>No purchases to show.</p>}
          {list.map(e=>{
            const {asset,fill} = e.investment!;
            return <button key={e.id} className="purchase-row" aria-pressed={e.id === selected}
              onClick={() => { setSelected(e.id); document.documentElement.scrollTop = 0; }}>
              <span><b>{asset}</b><small>{dateLabel(parseDateKey(e.date),{dateStyle:"medium"})}{e.date>book.today && " · Scheduled"}</small></span>
              <span>{e.title}<small>{e.method}</small></span>
              <span>{fill ? mask(quantity(+fill.units)+" units") : "Amount only"}
                <small>{fill && mask("@ "+dollars(+fill.price,12))}</small></span>
              <span><b>{mask(money(e.amount,e.currency))}</b><small>{fill && mask(dollars(usdCost(fill)))}</small></span>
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
      {options && <InvestmentSettingsEditor book={book} settings={settings} onClose={() => setOptions(false)} />}
    </div>
  </main>;
}

type Mask = (text: string) => string;
function PurchaseDetail({entry,mask,edit,close}: {entry:Expense;mask:Mask;edit:()=>void;close:()=>void}) {
  const {asset,fill} = entry.investment!;
  return <section className="purchase-detail" aria-label="Selected investment">
    <header>
      <h2>{asset} · {dateLabel(parseDateKey(entry.date),{dateStyle:"medium"})}</h2>
      <button className="secondary-button" onClick={edit}><Pencil size={13}/>Edit</button>
      <button onClick={close}>Close</button>
    </header>
    <dl>
      <div><dt>Account debit</dt><dd>{mask(money(entry.amount,entry.currency))}</dd></div>
      {fill && <>
        <div><dt>Quantity</dt><dd>{mask(quantity(+fill.units))}</dd></div>
        <div><dt>Unit price</dt><dd>{mask(dollars(+fill.price,12))}</dd></div>
        <div><dt>Before fees</dt><dd>{mask(dollars(+fill.price * +fill.units))}</dd></div>
        <div><dt>Fee</dt><dd>{mask(dollars(+fill.fee,12))}</dd></div>
        <div><dt>Cost incl. fee</dt><dd>{mask(dollars(usdCost(fill)))}</dd></div>
        <div><dt>Effective unit cost</dt><dd>{mask(dollars(usdCost(fill)/+fill.units,12))}</dd></div>
        <div><dt>{entry.currency} per USD</dt><dd>{mask(fill.fx)}</dd></div>
      </>}
    </dl>
    <small>{mask([entry.title,entry.method,entry.reference,entry.notes].filter(Boolean).join(" · "))}</small>
  </section>;
}

function Portfolio({entries,settings,today,hidden,prices,add,market,log}: {
  market:Market;
  entries:Expense[]; settings:InvestmentSettings; today:string; hidden:boolean;
  prices:()=>void; add:(asset?:string)=>void; log:(asset:string)=>void;
}) {
  const book = holdings(entries,settings,today,market.quotes);
  const {cashOnly,scheduled} = book;
  return <>
    <PortfolioTable log={log} book={book} market={market} add={add} prices={prices} hidden={hidden}/>
    {cashOnly > 0 && <p>{cashOnly} amount-only {cashOnly===1 ? "record is" : "records are"} included in cash invested, not in unit valuations.</p>}
    {scheduled > 0 && <p>Scheduled purchases ({scheduled}) count from their recorded date.</p>}
  </>;
}
