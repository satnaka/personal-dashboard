import { CURRENCIES, type Expense, type Balances } from "./expenses";
import { type InvestmentSettings, type Fill } from "./investment";
import { coinFor, type Quotes } from "./market";

export const figure = (n: number, scale = 2) => n.toLocaleString("en-US", {
  minimumFractionDigits: Math.min(2,scale), maximumFractionDigits:scale
});
export const quantity = (n: number) => n.toLocaleString("en-US",{maximumFractionDigits:12});
export const dollars = (n:number, digits = 2) => "USD " + figure(n,digits);
export const rm = (n:number) => "MYR " + figure(n);
export const percent = (ratio:number) => figure(100*ratio) + "%";
export const usdCost = (f: Fill) => Number(f.units)*Number(f.price)+Number(f.fee);

export function holdings(entries: Expense[], settings: InvestmentSettings, today: string, quotes?: Quotes) {
  const cash: Balances = { SAR:0, MYR:0, PHP:0 };
  const lots = new Map<string,{ units:number; cost:number; fees:number; count:number }>();
  let cashOnly = 0, scheduled = 0;
  for (const e of entries) {
    if (!e.investment) continue;
    if (e.date > today) { scheduled++; continue; }
    cash[e.currency] += e.amount;
    const {asset,fill} = e.investment;
    if (!fill) { cashOnly++; continue; }
    const lot = lots.get(asset) ?? {units:0,cost:0,fees:0,count:0};
    lot.units += Number(fill.units);
    lot.cost += usdCost(fill);
    lot.fees += Number(fill.fee);
    lot.count++;
    lots.set(asset,lot);
  }
  const positions = [...lots].map(([asset,lot]) => {
    const coin = coinFor(asset);
    const quote = coin && quotes ? quotes[coin]?.USD?.price : settings.quotes.find(q => q.asset === asset)?.price;
    const value = quote ? lot.units * quote : null;
    return {...lot,asset,average:lot.cost/lot.units,quote,value,profit:value === null ? null : value-lot.cost};
  }).sort((a,b) => b.cost-a.cost);
  const cost = positions.reduce((acc,p) => acc+p.cost,0);
  const fees = positions.reduce((acc,p) => acc+p.fees,0);
  // Never count an unquoted holding as worthless.
  const value = !lots.size || positions.some(p => p.value === null) ? null :
    positions.reduce((acc,p) => acc+p.value!,0);
  return {cash:CURRENCIES.map(currency => ({currency,amount:cash[currency]})).filter(c => c.amount),
    positions,cashOnly,scheduled,cost,fees,value,profit:value === null ? null : value-cost};
}
