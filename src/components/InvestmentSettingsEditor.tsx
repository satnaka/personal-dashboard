import { useState, type FormEvent } from "react";
import { COINS, validSettings, type InvestmentSettings } from "../lib/investment";
import type { ExpenseBook } from "../lib/useExpenses";
import { Dialog } from "./CalendarParts";

interface Props {
  settings: InvestmentSettings;
  book: ExpenseBook;
  onClose: () => void;
}
export function InvestmentSettingsEditor({settings, book, onClose}: Props) {
  const {plan} = settings;
  const [enabled, setEnabled] = useState(!!plan);
  const [error,setError] = useState("");
  const assets = Array.from(new Set([...COINS,...settings.quotes.map(q=>q.asset),
    ...book.investments.filter(e=>e.investment?.fill).map(e=>e.investment!.asset)]));
  const field = (name:string,label:string,value?:number,required=true) =>
    <label className="form-field" key={name}>{label}
      <input name={name} inputMode="decimal" placeholder={required ? "Enter value" : "Optional"}
        required={required} defaultValue={value} />
    </label>;
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (key:string) => Number(String(data.get(key)??"").trim().replace(",","."));
    const next:InvestmentSettings = {
      ...settings,
      myrRate:read("fx"),
      quotes:assets.flatMap((asset,i) => data.get("p"+i) ? [{asset,price:read("p"+i)}] : []),
      plan:enabled ? {
        monthly:read("monthly"),months:read("months"),exit:read("exit"),
        targetPct:read("target"),dropPct:read("drop"),bottom:read("bottom"),
        targets:COINS.map(asset=>read("t"+asset)),weights:COINS.map(asset=>read("w"+asset)),
        funds:[0,1].map(i=>({limit:read("limit"+i),balance:read("held"+i),rate:read("rate"+i)}))
      } : null
    };
    if (next.plan) {
      const p = next.plan;
      if (Math.abs(p.weights.reduce((a,b)=>a+b,0)-100)>1e-8) return setError("Allocations must total 100%.");
      if (p.exit<=p.months || p.exit>37 || p.bottom>=p.exit) return setError("Exit must be after the bottom and no earlier than the last buy (buy 1 is t=2). Latest exit: t=37.");
    }
    if (!validSettings(next)) return setError("Check positive prices, months, percentages and non-negative fund values. Use numbers without thousands separators.");
    try {
      await book.commit({action:"save",entry:next});
      onClose();
    } catch(err) {setError((err as Error).message);}
  }
  return <Dialog title="Prices & plan" panel onClose={()=>{ if(!book.busy) onClose(); }}>
    <form className="transaction-form" onSubmit={submit}>
      <strong>Reference prices · USD</strong>
      <small>BTC, ETH and XRP inputs are for DCA scenarios only. Other assets use manual USD prices in the portfolio.</small>
      <div className="form-grid">
        {assets.map((a,i)=>field("p"+i,a+" price",settings.quotes.find(q=>q.asset===a)?.price,enabled && i<3))}
        {field("fx","Default MYR per USD",settings.myrRate||undefined,false)}
      </div>
      {!plan && <label className="night-check">
        <input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)} />Set up DCA plan
      </label>}
      {enabled && <>
        <strong>DCA · Jan 2027 – Dec 2029</strong>
        <small>Enter 1–36 buys. The first buy is t=2 and December 2029 is t=37.</small>
        <div className="form-grid">
          {field("monthly","Monthly MYR",plan?.monthly)}
          {field("months","Monthly buys",plan?.months)}
          {field("exit","Exit month (t)",plan?.exit??37)}
          {field("target","Target reached (%)",plan?.targetPct)}
          {field("drop","Initial drop (%)",plan?.dropPct)}
          {field("bottom","Bottom month (t)",plan?.bottom)}
        </div>
        <strong>Targets & allocation</strong>
        {COINS.map((a,i)=><div className="form-grid" key={a}>
          {field("t"+a,a+" target (USD)",plan?.targets[i])}
          {field("w"+a,a+" share (%)",plan?.weights[i])}
        </div>)}
        {["ASB","ASB 2"].map((a,i)=><div key={a} className="form-grid">
          {field("limit"+i,a+" cap (MYR)",plan?.funds[i].limit??0)}
          {field("held"+i,a+" balance",plan?.funds[i].balance??0)}
          {field("rate"+i,a+" rate (%)",plan?.funds[i].rate??0)}
        </div>)}
      </>}
      {error && <p className="ledger-error" role="alert">{error}</p>}
      <button className="primary-button" disabled={book.busy}>{book.busy ? "Saving…" : "Save settings"}</button>
    </form>
  </Dialog>;
}
