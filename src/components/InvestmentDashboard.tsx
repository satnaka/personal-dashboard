import { useState } from "react";
import { ArrowLeft, Eye, EyeOff, Pencil, Plus, SlidersHorizontal, TrendingUp } from "lucide-react";
import { dateLabel } from "../lib/calendar";
import { parseDateKey } from "../lib/duty";
import { money, type Currency, type Expense } from "../lib/expenses";
import { dollars, holdings, percent, quantity, usdCost } from "../lib/holdings";
import { blankSettings, simulate, type InvestmentSettings } from "../lib/investment";
import type { ExpenseBook } from "../lib/useExpenses";
import { TransactionEditor } from "./TransactionEditor";
import { masked } from "./ExpenseOverview";
import { InvestmentSettingsEditor } from "./InvestmentSettingsEditor";
import { InvestmentPlan } from "./InvestmentPlan";
import type { Market } from "../lib/market";
import { MarketSource } from "./MarketSummary";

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
  const [editing,setEditing] = useState<Expense | "new" | null>(null);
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
        <button className="primary-button" onClick={() => setEditing("new")}><Plus size={16}/>Record investment</button>
      </div>
      <nav className="invest-tabs" aria-label="Investment views">
        {["Portfolio","DCA plan","ASB"].map(tab =>
          <button key={tab} aria-pressed={view === tab} onClick={() => setView(tab)}>{tab}</button>)}
      </nav>
      {view === "Portfolio" ? <>
        {detail && <PurchaseDetail entry={detail} mask={mask} edit={() => setEditing(detail)} close={() => setSelected("")}/>}
        <Portfolio entries={entries} settings={settings} today={book.today} mask={mask} hidden={hidden} market={market}
          prices={showSettings} add={() => setEditing("new")} />
        <section className="purchase-list">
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
      {editing && <TransactionEditor kind="expense" purchase original={editing === "new" ? undefined : editing}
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

function Portfolio({entries,settings,today,mask,hidden,prices,add,market}: {
  market:Market;
  entries:Expense[]; settings:InvestmentSettings; today:string; mask:Mask; hidden:boolean;
  prices:()=>void; add:()=>void;
}) {
  const {cash,cost,fees,positions,profit,value,cashOnly,scheduled} = holdings(entries,settings,today,market.quotes);
  if (!entries.length) return <section className="investment-empty">
    <TrendingUp size={28} /><h2>Start with a purchase</h2>
    <p>Record an investment here or choose Investment in Expenses. Both use one account entry.</p>
    <button className="secondary-button" onClick={add}>Add first purchase</button>
  </section>;
  return <>
    <section className="invest-position">
      <div className="basis">
        <small>Cost of tracked units · USD</small>
        <strong>{mask(dollars(cost).slice(4))}</strong>
        <small>Includes {mask(dollars(fees))} in fees</small>
      </div>
      <dl>
        <div><dt>Estimated value</dt><dd>{value === null ? "—" : mask(dollars(value))}</dd></div>
        <div><dt>Unrealised P/L</dt>
          <dd className={profit === null || hidden ? "" : profit < 0 ? "loss" : "gain"}>
            {profit === null ? "—" : mask(dollars(profit)+" · "+percent(profit/cost))}
          </dd>
        </div>
        <div><dt>Cash invested</dt><dd>{cash.map(c=><span data-currency={c.currency} key={c.currency}>
          {mask(money(c.amount,c.currency))}</span>)}</dd></div>
      </dl>
    </section>
    {positions.length>0 && <section className="holdings">
      <header><h2>Holdings</h2>{!hidden && <MarketSource market={market}/>}
        <button onClick={prices}>Manual prices</button></header>
      <p>BTC, ETH and XRP use live USD prices. Other assets use manual prices.
        {value===null && !hidden && " Total value needs a price for each holding."}</p>
      {!hidden && <div className="cost-ribbon" aria-label="Share of total cost">
        {positions.map((p,i)=><span key={p.asset} data-hue={i%5} style={{flex:p.cost}}
          title={p.asset+" · "+percent(p.cost/cost)} />)}
      </div>}
      {positions.map((p,i)=><div key={p.asset} className="asset-row">
        <div><b><i data-hue={i%5}/>{p.asset}</b><small>{mask(percent(p.cost/cost))} of cost</small></div>
        <div><small>Quantity</small>{mask(quantity(p.units))}</div>
        <div><small>Cost / Fees</small>{mask(dollars(p.cost)+" / "+quantity(p.fees))}</div>
        <div><small>Avg. per unit</small>{mask(dollars(p.average,10))}</div>
        <div><small>Price / Value</small>{hidden ? masked : p.quote ? dollars(p.quote,6)+" / "+quantity(Math.round(p.value!*100)/100) : "Not priced"}</div>
        <div><small>Unrealised P/L</small>
          <b className={p.profit===null || hidden ? "" : p.profit<0 ? "loss" : "gain"}>{p.profit===null?"—":mask(dollars(p.profit))}</b></div>
      </div>)}
    </section>}
    {cashOnly > 0 && <p>{cashOnly} amount-only {cashOnly===1 ? "record is" : "records are"} included in cash invested, not in unit valuations.</p>}
    {scheduled > 0 && <p>Scheduled purchases ({scheduled}) count from their recorded date.</p>}
  </>;
}
