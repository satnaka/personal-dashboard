import { CURRENCIES, type Currency, type Trade } from "./expenses";
import { replayTrades, unitText } from "./trades";
import { COINS, type Coin } from "./investment";

export const ids = { BTC:"bitcoin", ETH:"ethereum", XRP:"ripple" };
const units = ["USD", ...CURRENCIES] as const;
type Unit = typeof units[number];
type Quote = { price:number; dayAgo:number | null; updated:number };
export type Quotes = Partial<Record<Coin, Partial<Record<Unit, Quote>>>>;
export type Market = { quotes:Quotes; previous:Quotes; status:"loading" | "ready" | "unavailable" };
export const priceUrl = "https://api.coingecko.com/api/v3/simple/price?ids=" + Object.values(ids).join(",")
  + "&vs_currencies=" + units.join(",").toLowerCase() + "&include_last_updated_at=true&include_24hr_change=true&precision=full";
export const initialMarket: Market = {quotes:{},previous:{},status:"loading"};
export const validFor = 5 * 60_000;

export function coinFor(asset:string) {
  return COINS.find(c => c === asset || ids[c].toUpperCase() === asset);
}

// Match the decimal trade inputs without exponent notation or grouping.
const quoteDigits = new Intl.NumberFormat("en-US",{useGrouping:false,maximumFractionDigits:12});
function decimal(value:number) {
  if (!Number.isFinite(value) || value<=0 || value>=1e10) return "";
  const text = quoteDigits.format(value);
  return text==="0" ? "" : text;
}

export function saleQuote(quotes:Quotes, asset:string, currency:Currency, now:number) {
  const coin = coinFor(asset);
  const fresh = (q?:Quote) => q && q.updated<=now+60_000 && now-q.updated<validFor && q.price>0 && Number.isFinite(q.price);
  const usd = coin && quotes[coin]?.USD;
  const price = usd && fresh(usd) ? decimal(usd.price) : "";
  // Infer FX from two prices for the same asset and tick, never from the
  // user's editable sale price. Another quoted pair can supply FX on its own.
  for (const id of new Set(coin ? [coin,...COINS] : COINS)) {
    const local = quotes[id]?.[currency], dollar = quotes[id]?.USD;
    if (!local || !dollar || !fresh(local) || !fresh(dollar) || local.updated!==dollar.updated) continue;
    const fx = decimal(local.price/dollar.price);
    if (fx) return {price,fx,updated:price && usd ? Math.min(usd.updated,local.updated) : local.updated};
  }
  return price && usd ? {price,fx:"",updated:usd.updated} : null;
}

export function readQuotes(input:unknown, now:number): Quotes {
  const quotes:Quotes = {};
  if (!input || typeof input !== "object") return quotes;
  for (const coin of COINS) {
    const row = (input as Record<string,Record<string,unknown>>)[ids[coin]];
    const time = row?.last_updated_at;
    if (typeof time !== "number" || !Number.isSafeInteger(time)) continue;
    const updated = time * 1000;
    if (updated > now + 60_000 || now - updated >= validFor) continue;
    for (const unit of units) {
      const key = unit.toLowerCase();
      const price = row[key], change = row[key+"_24h_change"];
      if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) continue;
      const dayAgo = typeof change === "number" && Number.isFinite(change) && change > -100
        ? price / (1 + change / 100) : null;
      (quotes[coin] ??= {})[unit] = {price, dayAgo, updated};
    }
  }
  return quotes;
}

export function accountInvestment(entries: Trade[], currency: Currency, today: string, market: Market) {
  let excluded = 0;
  const lots = new Map<Coin,number>();
  for (const entry of entries) {
    if (entry.currency !== currency || entry.date > today || !entry.investment) continue;
    if (!entry.investment.fill) excluded++;
  }
  for (const p of replayTrades(entries,today).lots.values()) {
    if (p.currency !== currency || !p.units) continue;
    const coin = coinFor(p.asset);
    if (!coin) { excluded += p.count; continue; }
    lots.set(coin, Number(unitText(p.units)));
  }

  const empty = {value:null, change:null, since:"", excluded, tracked:lots.size > 0};
  if (!lots.size) return empty;
  let current = 0, previous = 0, dayAgo = 0;
  for (const [coin,quantity] of lots) {
    const quote = market.quotes[coin]?.[currency];
    // Never silently price an incomplete basket at zero or at its purchase price.
    if (!quote) return empty;
    current += quantity * quote.price;
    previous += quantity * (market.previous[coin]?.[currency]?.price ?? NaN);
    dayAgo += quantity * (quote.dayAgo ?? NaN);
  }
  const value = Math.round(current * 100);
  if (!Number.isSafeInteger(value)) return empty;
  // Reprice the same quantities on both sides. Cash activity cannot trigger a pulse.
  const last = Number.isFinite(previous);
  const change = value - Math.round((last ? previous : dayAgo) * 100);
  return {...empty, value, change:Number.isSafeInteger(change) ? change : null,
    since:last ? "since update" : "24h"};
}

export type InvestmentValue = ReturnType<typeof accountInvestment>;
export function movement(investment?: InvestmentValue) {
  return investment?.change ? investment.change > 0 ? "up" : "down" : undefined;
}
