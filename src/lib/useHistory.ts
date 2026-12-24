import { useEffect, useState } from "react";
import { COINS, type Coin } from "./investment";
import { ids } from "./market";

export const periods = {"1D":1,"1W":7,"1M":30,"1Y":365} as const;
export type Period = keyof typeof periods;
type Sample = [number,number];
type History = Partial<Record<Coin,Sample[]>>;
const day = 86_400_000;
const cache = new Map<string,{expires:number;points:Sample[]}>();

export function historyPoints(input:unknown,now:number) {
  if (!Array.isArray(input)) return [];
  return input.filter((item):item is Sample=>Array.isArray(item) &&
    Number.isSafeInteger(item[0]) && item[0] > 0 && item[0] <= now + 60_000 &&
    Number.isFinite(item[1]) && item[1] > 0).sort((a,b)=>a[0]-b[0]);
}

// Use hourly observations for day/week/month and daily observations for a year.
// An absent history never affects the current market value.
export function priceTrend(points:Sample[] | undefined, days:number, live?:{updated:number;price:number}) {
  if (!live || !points?.length) return null;
  const start = live.updated - days*day;
  const line = points.filter(([t])=>t >= start && t < live.updated);
  if (!line.length || line[0][0] - start > (days === 365 ? 2*day : 2*3600_000)) return null;
  const samples = line.map(([,price])=>price);
  samples.push(live.price);
  return {samples,change:live.price / samples[0] - 1};
}

export function useHistory(enabled:boolean, period:Period) {
  const [series,setSeries] = useState<{days:number;data:History}>();
  const days = period === "1Y" ? 365 : 30;
  useEffect(()=>{
    if (!enabled) return;
    const request = new AbortController();
    const timeout = window.setTimeout(()=>request.abort(),12_000);
    let active = true;
    async function load(coin:Coin) {
      const url = "https://api.coingecko.com/api/v3/coins/"+ids[coin]+"/market_chart?vs_currency=usd&days="+days;
      const recent = cache.get(url);
      if (recent && recent.expires > Date.now()) return recent.points;
      try {
        const response = await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",signal:request.signal});
        if (!response.ok) return [];
        const points = historyPoints((await response.json()).prices,Date.now());
        if (points.length) cache.set(url,{expires:Date.now()+15*60_000,points});
        return points;
      } catch { return []; }
    }
    Promise.all(COINS.map(async coin=>[coin,await load(coin)] as const)).then(rows=>{
      window.clearTimeout(timeout);
      if (active) setSeries({days,data:Object.fromEntries(rows)});
    });
    return ()=>{active=false; window.clearTimeout(timeout); request.abort();};
  },[enabled,days]);
  return enabled && series?.days === days ? series.data : undefined;
}
