import { roll } from "./NumberTicker";
import { COINS, purchaseDebit, type Fill } from "../lib/investment";
import { money, type Currency } from "../lib/expenses";

export function inferInvestment(text: string) {
  const symbol = /\b(BTC|ETH|XRP|BITCOIN|ETHEREUM|RIPPLE|ASB(?: 2)?)\b/i.exec(text)?.[1].toUpperCase();
  if (symbol) return symbol === "BITCOIN" ? "BTC" : symbol === "ETHEREUM" ? "ETH" : symbol === "RIPPLE" ? "XRP" : symbol;
  return /\b(investments?|crypto|pelaburan)\b/i.test(text) ? "" : null;
}

interface Props {
  unit: Currency;
  asset: string;
  setAsset: (asset: string) => void;
  details: boolean;
  toggle: (value: boolean) => void;
  fill: Fill;
  setFill: (value: Fill) => void;
}

export function InvestmentFields({unit,asset,setAsset,details,toggle,fill,setFill}: Props) {
  const cost = purchaseDebit({...fill,fee:fill.fee || '0'});
  const field = (name: keyof Fill, label: string, placeholder: string) => (
    <label className="form-field"><span>{roll(label)}</span>
      <input inputMode="decimal" required={name !== "fee"} placeholder={placeholder}
        value={fill[name]} onChange={e => setFill({...fill,[name]:e.target.value.trim().replace(",",".").replace(/^\./,"0.")})} />
    </label>
  );
  return <div className="buy-fields">
    <label className="form-field">Asset or ticker
      <input required value={asset} maxLength={20} placeholder="BTC, ASB, gold…" list="investment-assets"
        onChange={e => setAsset(e.target.value.toUpperCase())} />
      <datalist id="investment-assets">{[...COINS,"ASB","ASB 2","GOLD"].map(s => <option key={s} value={s} />)}</datalist>
    </label>
    <label className="night-check">
      <input type="checkbox" checked={details} onChange={e => toggle(e.target.checked)} />
      Track units and purchase price
    </label>
    {details ? <>
      <div className="form-grid">
        {field("price","Unit price (USD)","0.00")}
        {field("units","Quantity","0.00000000")}
        {field("fee","Fee (USD)","0.00")}
        {field("fx",unit+" per USD","Exchange rate")}
      </div>
      <div className="remit-note" aria-live="polite">
        <strong>{cost ? <>{roll(money(cost,unit))} including fees</> : "Enter price, quantity and exchange rate"}</strong>
        <small>Cash debit = (price × quantity + fee) × rate. No trade is placed.</small>
      </div>
    </> : <small>Amount only. This reduces your {unit} balance without adding units.</small>}
  </div>;
}
