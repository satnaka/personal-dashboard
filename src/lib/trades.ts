import type { Currency, Sale, Trade } from "./expenses";
import { type Fill } from "./investment";

// Keep exact 12-decimal inventory through partial and full fills.
const scale = 1_000_000_000_000n;
function atoms(units:string) {
  const [whole,part=""] = units.split(".");
  return BigInt(whole + part.padEnd(12,"0"));
}
export function unitText(units:bigint) {
  const part = (units % scale).toString().padStart(12,"0").replace(/0+$/,"");
  return String(units / scale) + (part ? "."+part : "");
}
export const usdCost = (f:Fill) => Number(f.price)*Number(f.units)+Number(f.fee);
export const netUsd = (f:Fill) => Number(f.price)*Number(f.units)-Number(f.fee);

export const symbol = (asset:string) => asset==="BITCOIN" ? "BTC" : asset==="ETHEREUM" ? "ETH" : asset==="RIPPLE" ? "XRP" : asset;
export const positionKey = (asset:string,currency:Currency) => symbol(asset)+":"+currency;

export type Position = {
  asset:string; currency:Currency; units:bigint;
  cashCost:number; cost:number; fees:number; count:number;
};
export type Result = {
  cost:number; profit:number; cashCost:number; cashProfit:number;
  before:bigint; after:bigint;
};

function reducePosition(lot:Position, sale:Sale):Result|null {
  const {fill} = sale.investment;
  const sold = atoms(fill.units), before = lot.units;
  if (sold <= 0n || sold > before) return null;
  // Allocate the remaining local cost proportionally, clearing the last cent on close.
  const cashCost = Number((BigInt(lot.cashCost)*sold + before/2n) / before);
  const ratio = Number(sold)/Number(before);
  const cost = lot.cost * ratio;
  lot.cashCost -= cashCost;
  lot.units -= sold;
  lot.cost -= cost;
  lot.fees *= 1-ratio;
  if (!lot.units) lot.count = 0;
  return {cost,profit:netUsd(fill)-cost,cashCost,cashProfit:sale.amount-cashCost,before,after:lot.units};
}

// Entries arrive newest first (D1 rowid). On one day, replay in creation order.
// Historical edits reprice later sales, but cannot create a short position.
export function replayTrades(entries: Trade[], through = "9999-12-31") {
  const lots = new Map<string,Position>();
  const sales = new Map<string,Result>();
  let invalid: Sale | null = null;
  let realised = 0, bought = 0;
  const trades = entries.slice().reverse().sort((a,b)=>a.date.localeCompare(b.date));
  for (const entry of trades) {
    if (entry.date > through || !entry.investment?.fill) continue;
    const {currency} = entry;
    const {asset,fill} = entry.investment;
    const key = positionKey(asset,currency);
    const lot = lots.get(key) ?? {
      asset:symbol(asset),currency,units:0n,cashCost:0,cost:0,fees:0,count:0
    };
    if (entry.kind==="sale") {
      const result = reducePosition(lot,entry);
      if (!result) { invalid = entry; break; }
      sales.set(entry.id,result);
      realised += result.profit;
    } else {
      lot.units += atoms(fill.units);
      lot.cashCost += entry.amount;
      lot.cost += usdCost(fill);
      lot.fees += Number(fill.fee);
      lot.count++;
      bought += usdCost(fill);
    }
    lots.set(key,lot);
  }
  return {lots,sales,realised,bought,invalid};
}

export function replaceTrade(entries:Trade[], id:string, next?:Trade) {
  if (!next) return entries.filter(e=>e.id!==id);
  return entries.some(e=>e.id===id) ? entries.map(e=>e.id===id?next:e) : [next,...entries];
}
