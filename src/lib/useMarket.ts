import { useEffect, useState } from "react";
import { initialMarket, priceUrl, readQuotes, validFor, type Market } from "./market";

const minute = 60_000;
const unavailable: Market = {...initialMarket, status:"unavailable"};

// Public prices only. No account details, cookies, or transaction data leave the dashboard.
export function useMarket(enabled: boolean) {
  const [market, setMarket] = useState<Market>(initialMarket);
  useEffect(() => {
    if (!enabled) { setMarket(initialMarket); return; }
    let timer: number, expiry: number, timeout: number;
    let pending: AbortController | undefined;
    let next = 0, failures = 0;

    function schedule() {
      window.clearTimeout(timer);
      if (document.hidden || pending) return;
      timer = window.setTimeout(refresh, Math.max(0, next - Date.now()));
    }

    async function refresh() {
      if (document.hidden || pending) return;
      const request = new AbortController();
      pending = request;
      timeout = window.setTimeout(() => request.abort(), 10_000);
      let retryAfter = 0;
      try {
        const response = await fetch(priceUrl, {
          credentials:"omit", referrerPolicy:"no-referrer", signal:request.signal
        });
        if (!response.ok) {
          const seconds = Number(response.headers.get("Retry-After"));
          if (Number.isFinite(seconds)) retryAfter = Math.min(seconds * 1000, 3600_000);
          throw new Error("Price service unavailable");
        }
        const quotes = readQuotes(await response.json(), Date.now());
        if (pending !== request) return;
        const timestamps = Object.values(quotes).flatMap(row => Object.values(row).map(q => q.updated));
        if (!timestamps.length) throw new Error("No current prices");
        failures = 0;
        setMarket(old => ({quotes, previous:old.quotes, status:"ready"}));
        window.clearTimeout(expiry);
        expiry = window.setTimeout(() => setMarket(unavailable), Math.min(...timestamps) + validFor - Date.now());
      } catch {
        if (pending !== request) return;
        failures++;
        setMarket(unavailable);
      } finally {
        window.clearTimeout(timeout);
        if (pending === request) {
          pending = undefined;
          next = Date.now() + Math.max(retryAfter, Math.min(5, 2 ** failures) * minute);
          schedule();
        }
      }
    }

    document.addEventListener("visibilitychange",schedule);
    schedule();
    return () => {
      document.removeEventListener("visibilitychange",schedule);
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      window.clearTimeout(timeout);
      pending?.abort();
      pending = undefined;
    };
  }, [enabled]);
  return enabled ? market : initialMarket;
}
