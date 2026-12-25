import { roll } from "./NumberTicker";
import { TrendingDown, TrendingUp } from "lucide-react";
import { amountText } from "../lib/expenses";
import { movement, type InvestmentValue, type Market } from "../lib/market";

export function MarketSource({market}: {market:Market}) {
  const times = Object.values(market.quotes).flatMap(row => Object.values(row).map(q => q.updated));
  const updated = times.length ? new Date(Math.min(...times)).toLocaleTimeString([], {
    hour:"2-digit",minute:"2-digit",second:"2-digit"
  }) : null;
  return <small className="market-source">
    <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko</a>
    {" · "}{updated ? "As of " + updated : market.status === "loading" ? "Updating…" : "Prices unavailable"}
  </small>;
}

export function PriceMove({investment}: {investment:InvestmentValue}) {
  const direction = movement(investment);
  const {change,since} = investment;
  if (change === null) return null;
  return <span className="price-move" data-direction={direction}>
    {direction === "up" ? <TrendingUp size={15} aria-hidden/> : direction === "down" ? <TrendingDown size={15} aria-hidden/> : null}
    {change > 0 ? "+" : ""}{roll(amountText(change))} <span>{since}</span>
  </span>;
}
