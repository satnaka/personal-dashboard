import { roll } from "./NumberTicker";
import { Fragment, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronsUpDown, Plus } from "lucide-react";
import { money } from "../lib/expenses";
import { dollars, figure, percent, quantity, type holdings } from "../lib/holdings";
import { COINS } from "../lib/investment";
import { coinFor, type Market } from "../lib/market";
import { periods, priceTrend, useHistory, type Period } from "../lib/useHistory";
import { MarketSource } from "./MarketSummary";
import { masked } from "./ExpenseOverview";

type Book = ReturnType<typeof holdings>;
type Props = {
  book:Book; market:Market; hidden:boolean; add:(asset?:string)=>void; sell:()=>void; log:(asset:string)=>void; prices:()=>void;
};
const labels = {asset:"Asset",weight:"Weight",trend:"Trend",quote:"Last price",change:"Change",value:"Market value"};
type SortKey = Exclude<keyof typeof labels,"trend">;
const tones = (n:number|null, hidden:boolean) => hidden || !n ? "" : n>0 ? "gain" : "loss";
const usd = (value:number,precision=2) => "$"+figure(value,precision);
const signed = (n:number) => (n<0 ? "−" : n>0 ? "+" : "")+usd(Math.abs(n));
const coinNames = {BTC:"Bitcoin",ETH:"Ethereum",XRP:"XRP Ledger"};

function Sparkline({values}:{values:number[]}) {
  const min = Math.min(...values), max = Math.max(...values);
  const points = values.map((v,i)=> (1+94*i/(values.length-1))+","+(min===max ? 16 : 29-26*(v-min)/(max-min)));
  return <svg className="spark" viewBox="0 0 96 32" aria-hidden="true">
    <polyline points={points.join(" ")} stroke="currentColor" fill="none" strokeWidth="1.55" strokeLinejoin="round"/>
  </svg>;
}

function Token({symbol}:{symbol:string}) {
  return <span className="spot-token" data-symbol={symbol} aria-hidden>
    {symbol==="BTC" ? "₿" : symbol==="ETH" ? "♦" : symbol==="XRP" ? "X" : symbol.slice(0,2)}
  </span>;
}

export function PortfolioTable({book,market,hidden,add,sell,prices,log}:Props) {
  const {positions,value,cost,profit,cash,fees,realised,bought} = book;
  const closed = !positions.length && book.sales.size > 0;
  const total = closed ? realised : profit===null ? null : profit + realised;
  const [period,setPeriod] = useState<Period>("1M");
  const [sort,setSort] = useState<{key:SortKey;asc:boolean}>({key:"value",asc:false});
  const [expanded,expand] = useState("");
  const history = useHistory(!hidden,period);
  const show = (text:string)=>hidden ? masked : roll(text);
  const rows = positions.map(p=>{
    const coin = coinFor(p.asset);
    const quote = coin && market.quotes[coin]?.USD;
    const trend = coin && priceTrend(history?.[coin],periods[period],quote);
    const change = period==="1D" && quote?.dayAgo ? quote.price/quote.dayAgo-1 : trend?.change ?? null;
    const weight = value && p.value !== null ? p.value/value : null;
    return {...p,coin,trend,change,weight,dayMove:quote?.dayAgo ? (quote.price-quote.dayAgo)*p.units : null};
  });
  const move = rows.length && rows.every(p=>p.dayMove !== null) ?
    rows.reduce((n,p)=>n+p.dayMove!,0) : null;
  rows.sort((a,b)=>{
    const x = a[sort.key], y = b[sort.key];
    if (x == null || y == null) return x == null ? y == null ? 0 : 1 : -1;
    const diff = typeof x === "number" && typeof y === "number" ? x-y : a.asset.localeCompare(b.asset);
    return sort.asc ? diff : -diff;
  });
  const [table,setTable] = useState(false);
  return <section className="spot" aria-label="Spot portfolio">
    <header>
      <h2>Spot portfolio</h2>
      {!hidden && <MarketSource market={market}/>}
      <button className="secondary-button" disabled={hidden || !bought} onClick={sell}
        title={hidden ? "Reveal amounts to record a sale" : !bought ? "Record a buy with units first" : "Record a completed sale"}>Record sell</button>
      <button className="primary-button" onClick={()=>add()}><Plus size={15}/>Record buy</button>
    </header>
    <dl className="position-summary">
      <div><dt>Market value · USD</dt><dd>{show(closed ? usd(0) : value===null ? "—" : usd(value))}</dd>
        <small>{move===null || hidden ? "Tracked units only" : <>{roll(signed(move))} · 24h</>}</small></div>
      <div><dt>Unrealised P/L</dt><dd className={tones(profit,hidden)}>{show(closed ? usd(0) : profit===null?"—":signed(profit))}</dd>
        <small>Cost {show(usd(cost))} incl. fees</small></div>
      <div><dt>Realised P/L</dt><dd className={tones(realised,hidden)}>{show(signed(realised))}</dd>
        <small>All sales · USD</small></div>
      <div><dt>Total return</dt><dd className={tones(total,hidden)}>{show(total===null || !bought ? "—" :
        (total>0?"+":"")+percent(total/bought))}</dd>
        <small>On {show(usd(bought))} invested</small></div>
    </dl>
    <header className="position-tools">
      <h3>Your holdings</h3>
      {!!rows.length && <div className="segments" role="group" aria-label="Holdings view">
        <button aria-pressed={!table} onClick={()=>setTable(false)}>List</button>
        <button aria-pressed={table} onClick={()=>setTable(true)}>Table</button>
      </div>}
    </header>
    {!rows.length ? <div className="spot-empty"><b>{closed ? "All positions closed" : "Start with a purchase"}</b>
      <p>{closed ? "No open positions. Your sales remain in the trade log." : "Record the units you bought to see their value and unrealised P/L."}</p></div>
      : !table ? rows.map(p=><div className="spot-row" key={p.asset}>
        <Token symbol={p.coin ?? p.asset}/>
        <div><b>{p.coin ? coinNames[p.coin] : p.asset}</b>
          <small>{hidden ? masked+" "+p.asset : roll(quantity(p.units)+" "+p.asset+" ·")} {show(p.value===null?"—":usd(p.value))}</small></div>
        <div><b className={tones(p.profit,hidden)}>{show(p.profit===null ? "—" : signed(p.profit))}</b>
          <small>Avg. {show(usd(p.average,p.average<1?6:2))}</small></div>
        <button className="secondary-button" onClick={()=>add(p.asset)}>Add</button>
        <button className="primary-button" onClick={()=>log(p.asset)}>History</button>
      </div>) : <>
      <div className="position-scroll">
        <table aria-label="Portfolio holdings">
          <thead><tr>{(Object.keys(labels) as (keyof typeof labels)[]).map(key=>{
            if (key==="trend") return <th key={key}>Trend · {period}</th>;
            const active = sort.key===key;
            const Icon = !active ? ChevronsUpDown : sort.asc ? ArrowUp : ArrowDown;
            return <th key={key} aria-sort={active ? sort.asc ? "ascending" : "descending" : "none"}>
              <button onClick={()=>setSort({key,asc:active?!sort.asc:key==="asset"})}>{labels[key]}<Icon size={12}/></button>
            </th>;
          })}</tr></thead>
          <tbody>{rows.map(p=><Fragment key={p.asset}>
            <tr>
              <th scope="row">
                <button aria-expanded={expanded===p.asset} onClick={()=>expand(expanded===p.asset ? "" : p.asset)}>
                  <span className="asset-monogram" aria-hidden>{p.asset.slice(0,2)}</span>
                  <span>{p.asset}<small>{p.coin ? coinNames[p.coin] : "Manual"}</small></span>
                  <ChevronDown size={13}/>
                </button>
              </th>
              <td>{show(p.weight===null ? "—" : percent(p.weight))}</td>
              <td className={tones(p.change,hidden)}>{!hidden && p.trend ? <Sparkline values={p.trend.samples}/> : "—"}</td>
              <td>{show(p.quote ? usd(p.quote,p.quote < 1 ? 6 : 2) : "—")}</td>
              <td className={tones(p.change,hidden)}>{show(p.change==null ? "—" : (p.change>0?"+":"")+percent(p.change))}</td>
              <td>{show(p.value===null ? "—" : usd(p.value))}</td>
            </tr>
            {expanded===p.asset && <tr className="position-detail"><td colSpan={6}>
              <dl>
                <div><dt>Quantity</dt><dd>{show(quantity(p.units))}</dd></div>
                <div><dt>Avg. cost per unit</dt><dd>{show(dollars(p.average,8))}</dd></div>
                <div><dt>Cost / Fees</dt><dd>{show(usd(p.cost)+" / "+usd(p.fees,6))}</dd></div>
                <div><dt>Unrealised P/L</dt><dd className={tones(p.profit,hidden)}>{show(p.profit===null ? "—" : signed(p.profit))}</dd></div>
              </dl>
            </td></tr>}
          </Fragment>)}</tbody>
        </table>
      </div>
    </>}
    <footer>
      <span>Remaining cost · {show(cash.map(c=>money(c.amount,c.currency)).join(" · ") || "—")} · {show(usd(fees))} in open fees</span>
      <button onClick={prices}>Manual prices</button>
    </footer>
    <header className="position-tools">
      <h3>Spot markets</h3>
      <div className="segments" role="group" aria-label="Price history period">
        {(Object.keys(periods) as Period[]).map(p=><button key={p} aria-pressed={p===period}
          onClick={()=>setPeriod(p)}>{p}</button>)}
      </div>
    </header>
    <div className="spot-grid">
      {COINS.map(coin=>{
        const q = market.quotes[coin]?.USD;
        const trend = priceTrend(history?.[coin],periods[period],q);
        const change = period==="1D" && q?.dayAgo ? q.price/q.dayAgo-1 : trend?.change ?? null;
        const owned = positions.filter(p=>coinFor(p.asset)===coin);
        const units = owned.reduce((n,p)=>n+p.units,0);
        const cost = owned.reduce((n,p)=>n+p.cost,0);
        return <article key={coin}>
          <div className="spot-identity">
            <Token symbol={coin}/>
            <div><b>{coinNames[coin]}</b><small>{coin} / USD</small></div>
            {!hidden && <span className={tones(change,false)}>{change===null ? "—" : roll((change>0?"+":"")+percent(change))}</span>}
          </div>
          <div className="spot-price">
            <div><small>Spot price</small><strong>{show(q?usd(q.price,q.price<1?6:2):"—")}</strong></div>
            {trend && !hidden && <span className={tones(change,false)}><Sparkline values={trend.samples}/></span>}
          </div>
          <dl>
            <div><dt>Units held</dt><dd>{show(quantity(units))}</dd></div>
            <div><dt>Avg. buy price</dt><dd>{show(units ? usd(cost/units,cost/units<1?6:2) : "—")}</dd></div>
          </dl>
          <button className="secondary-button" onClick={()=>add(coin)}>Record {coin} buy</button>
        </article>;
      })}
    </div>
  </section>;
}
