import { roll } from "./NumberTicker";
import { useEffect, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { METHODS, money, type Currency, type Sale } from "../lib/expenses";
import { saleProceeds, type Fill } from "../lib/investment";
import { saleQuote, type Market } from "../lib/market";
import { dollars } from "../lib/holdings";
import { netUsd, replayTrades, replaceTrade, symbol, unitText } from "../lib/trades";
import type { ExpenseBook } from "../lib/useExpenses";
import { Dialog } from "./CalendarParts";

interface Props {
  book:ExpenseBook;
  market:Market;
  currency:Currency;
  original?:Sale;
  close:()=>void;
  saved:(id:string)=>void;
}

export function SaleEditor({book,market,currency,original,close,saved}:Props) {
  const [id] = useState(()=>original?.id ?? crypto.randomUUID());
  const [date,setDate] = useState(original?.date ?? book.today);
  const [asset,setAsset] = useState(original?.investment.asset ?? "");
  const [source,setSource] = useState(original?.currency ?? currency);
  const [draft,setDraft] = useState<Partial<Fill>>(original?.investment.fill ?? {});
  const [method,setMethod] = useState<Sale["method"]>(original?.method ?? "Bank");
  const [notes,setNotes] = useState(original?.notes ?? "");
  const [reference,setReference] = useState(original?.reference ?? "");
  const [error,setError] = useState("");
  const [deleting,setDeleting] = useState(false);

  // The book is in reverse trade order, including same-day fills. When editing,
  // use inventory just before the original sale, not today's remaining units.
  const earlier = original ? book.investments.slice(book.investments.findIndex(e=>e.id===id)+1) : book.investments;
  const lots = [...replayTrades(earlier,date).lots.values()].filter(p=>p.units>0n);
  const assets = [...new Set(lots.map(p=>p.asset))];
  const ticker = assets.includes(symbol(asset)) ? symbol(asset) : assets[0];
  const sources = lots.filter(p=>p.asset===ticker);
  const lot = sources.find(p=>p.currency===source) ?? sources[0];
  const unit = lot?.currency ?? currency;
  const current = !original && date===book.today && !!lot;
  const live = current ? saleQuote(market.quotes,ticker,unit,Date.now()) : null;
  const [pinned,setPinned] = useState<typeof live>(null);
  // Freeze the first available quote. A refresh must never silently change
  // the settlement preview, even when the user deliberately empties a field.
  const quote = current ? pinned ?? live : null;
  useEffect(()=>{
    if (live && !pinned) setPinned(live);
  },[live,pinned]);
  const fill:Fill = {units:draft.units ?? "",fee:draft.fee ?? "",
    price:draft.price ?? quote?.price ?? "",fx:draft.fx ?? quote?.fx ?? ""};
  const execution = {...fill,fee:fill.fee || "0"};
  const amount = saleProceeds(execution);
  const sale:Sale|null = amount && lot && date && date<=book.today ? {
    id,revision:original?.revision ?? 0, kind:"sale",date,title:ticker+" sale",currency:unit,
    investment:{asset:ticker,fill:execution},amount,method,notes:notes.trim(),reference:reference.trim()
  } : null;
  const ledger = sale && replayTrades(replaceTrade(book.investments,id,sale));
  const result = ledger?.sales.get(id);
  const invalid = ledger?.invalid;
  const allowed = sale && !invalid && result;
  function input(key:keyof typeof fill,label:string) {
    return <label className="form-field"><span>{roll(label)}</span>
      <input required={key!=="fee"} inputMode="decimal" value={fill[key]} placeholder={key==="fee"?"0":"0.00"}
        onChange={e=>setDraft({...draft,[key]:e.target.value.trim().replace(",",".").replace(/^\./,"0.")})}/>
    </label>;
  }

  async function save(e:FormEvent) {
    e.preventDefault();
    if (book.busy || deleting || !sale || !allowed) return;
    try {
      await book.commit({action:"save",entry:sale});
      saved(sale.id);
    } catch (err) {setError((err as Error).message);}
  }
  async function remove() {
    if (!original || book.busy) return;
    try {
      await book.commit({action:"remove",id,revision:original.revision});
      saved("");
    } catch (err) {setError((err as Error).message);}
  }
  return <Dialog title={original ? "Edit sale" : "Record sell"} onClose={()=>{if (!book.busy) close();}}>
    <form className="transaction-form sale-form" onSubmit={save} onChange={()=>setError("")}>
      <div className="form-grid">
        <label className="form-field">Asset
          <select disabled={!!original || !lot} value={ticker ?? ""} onChange={e=>{
            setAsset(e.target.value); setDraft({}); setPinned(null);
          }}>{assets.map(a=><option key={a}>{a}</option>)}</select>
        </label>
        <label className="form-field">Original account
          <select disabled={!!original || !lot} value={unit} onChange={e=>{
            setSource(e.target.value as Currency); setDraft({price:draft.price,fee:draft.fee}); setPinned(null);
          }}>{sources.map(p=><option key={p.currency} value={p.currency}>
            {p.currency==="SAR" ? "Saudi Riyal" : p.currency==="PHP" ? "₱ Philippine Peso" : p.currency}
          </option>)}</select>
        </label>
        <label className="form-field">Sale date
          <input type="date" required min="1000-01-01" max={book.today} disabled={!!original}
            value={date} onChange={e=>{setDate(e.target.value);setDraft({});setPinned(null);}}/>
        </label>
        <label className="form-field">Payment method
          <select value={method} onChange={e=>setMethod(e.target.value as Sale["method"])}>
            {METHODS.map(m=><option key={m}>{m}</option>)}
          </select>
        </label>
      </div>
      {!lot ? <small>No tracked units on this date. Check the date or record a buy with a quantity first.</small> : <>
        <div className="sale-units">
          <span>Available · <b>{roll(unitText(lot.units))} {ticker}</b></span>
          <button type="button" onClick={()=>setDraft({...draft,units:unitText(lot.units)})}>Sell all</button>
        </div>
        <div className="form-grid">
          {input("units","Units sold")}
          {input("price","Sale price per unit (USD)")}
          {input("fee","Sale fee (USD)")}
          {input("fx",unit+" per USD")}
        </div>
        {!original && <div className="sale-quote">
          <span aria-live="polite">{!current ? "Use the price and rate on the sale date." :
            !quote ? market.status==="loading" ? "Getting CoinGecko prices…" : "No current quote. Enter the price and rate." :
            draft.price!==undefined && draft.fx!==undefined ? "Manual price and rate" :
            "CoinGecko · "+new Date(quote.updated).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})+
              (draft.price!==undefined ? " · Manual price" : !quote.price ? " · Enter price" : "")+
              (draft.fx!==undefined ? " · Manual FX" : !quote.fx ? " · Enter rate" : " · Est. FX")}</span>
          {live && (live.price && (draft.price!==undefined || live.price!==quote?.price) ||
              live.fx && (draft.fx!==undefined || live.fx!==quote?.fx)) &&
            <button type="button" onClick={()=>{
              setPinned(live);
              setDraft({...draft,price:live.price ? undefined : draft.price,fx:live.fx ? undefined : draft.fx});
            }}>{live.price && live.fx ? "Use latest" : live.price ? "Use latest price" : "Use latest rate"}</button>}
        </div>}
        {invalid ? <p role="alert" className="ledger-error">{invalid.id===id
          ? "Not enough units in "+unit+"."
          : "This would leave too few units for the sale on "+invalid.date+"."}</p>
          : fill.price && fill.units && fill.fx && !amount ?
            <p role="alert" className="ledger-error">Check units, price, fee and rate. Net proceeds must be positive. Use up to 12 decimal places.</p> : null}
        <div className="settlement" aria-live="polite">
          <div><span>Units left after sale</span><b>{result ? unitText(result.after)+" "+ticker : "—"}</b></div>
          <div><span>Cost of units sold</span><b>{result ? roll(money(result.cashCost,unit)) : "—"}</b></div>
          <div><span>Realised P/L</span><b className={result && result.cashProfit<0?"loss":"gain"}>
            {result ? roll(money(result.cashProfit,unit)) : "—"}</b></div>
          <div><span>Net proceeds · IN</span><strong>{allowed ? roll(money(sale!.amount,unit)) : "—"}</strong></div>
          <small>{allowed ? <>{roll(dollars(netUsd(execution),6))} after fees. </> : ""}Records an existing sale only. No trade will be placed.</small>
        </div>
        <details>
          <summary>Reference and notes</summary>
          <label className="form-field">Reference
            <input maxLength={80} value={reference} onChange={e=>setReference(e.target.value)}/>
          </label>
          <label className="form-field">Notes
            <textarea maxLength={600} value={notes} onChange={e=>setNotes(e.target.value)}/>
          </label>
        </details>
      </>}
      {error && <p role="alert" className="ledger-error">{error}</p>}
      {deleting && original && <p role="alert">Restore {original.investment.fill.units} {ticker} and remove the {roll(money(original.amount,unit))} credit? Later profits will be recalculated.</p>}
      <div className="duty-modal-actions">
        {original && <button className="delete-button" type="button" disabled={book.busy}
          onClick={()=>deleting ? remove() : setDeleting(true)}><Trash2 size={15}/>{deleting?"Confirm delete":"Delete"}</button>}
        <span/>
        <button type="button" className="secondary-button" disabled={book.busy} onClick={()=>deleting?setDeleting(false):close()}>Cancel</button>
        {!deleting && <button className="primary-button" disabled={!allowed || book.busy}>{original?"Save changes":"Save sale"}</button>}
      </div>
    </form>
  </Dialog>;
}
