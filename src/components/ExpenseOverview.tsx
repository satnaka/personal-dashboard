import { roll } from "./NumberTicker";
import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { dateLabel } from "../lib/calendar";
import { parseDateKey } from "../lib/duty";
import { movement, type InvestmentValue } from "../lib/market";
import { PriceMove } from "./MarketSummary";
import {
  amountText, daysInMonth, money, type Account, type Currency, type Posting
} from "../lib/expenses";

const names = { SAR: "Saudi Riyal", MYR: "Malaysian Ringgit", PHP: "Philippine Peso" };
export const masked = "••••••";

function dailyExpenses(items: Posting[], month: string) {
  const values = Array<number>(daysInMonth(month)).fill(0);
  for (const {entry, date, value} of items) {
    if (entry.kind === "expense") values[Number(date.slice(8)) - 1] -= value;
  }
  return values;
}

interface AccountsProps {
  values: Map<Currency, InvestmentValue>;
  period: number;
  accounts: Account[];
  currency: Currency;
  month: string;
  hidden: boolean;
  choose: (currency: Currency) => void;
}

export function CurrencyAccounts({ accounts, currency, month, hidden, choose, period, values }: AccountsProps) {
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rail.current!;
    const card = el.querySelector<HTMLElement>('[aria-pressed="true"]')!;
    const center = () => { el.scrollLeft = card.offsetLeft - (el.clientWidth - card.clientWidth) / 2; };
    center();
    window.addEventListener("resize",center);
    return () => window.removeEventListener("resize",center);
  }, [currency,accounts.length]);
  return (
    <div className="currency-rail" ref={rail} role="group" aria-label="Expense accounts">
      {accounts.map(a => {
        const daily = dailyExpenses(a.items.filter(item => !item.scheduled), month);
        const groups = Array.from({length: 8}, (_, i) =>
          daily.slice(i * 4, i * 4 + 4).reduce((sum,n) => sum + n, 0));
        const max = Math.max(1, ...groups);
        const active = a.currency === currency;
        const investment = values.get(a.currency);
        const total = a.balance + (investment?.value ?? 0);
        return (
          <button key={a.currency} aria-pressed={active} data-currency={a.currency}
            data-direction={movement(investment)} data-priced={investment?.value != null}
            aria-label={a.currency + " expenses"} aria-describedby={"balance-"+a.currency} onClick={() => choose(a.currency)}>
            <span className="wallet-card">
              <span className="rail-unit"><b>{roll(a.currency)}</b> {names[a.currency]}
                {active && <Check size={16} aria-hidden />}</span>
              <strong id={"balance-"+a.currency} className={!hidden && amountText(total).length > 9 ? "long-balance" : undefined}>
                {hidden ? masked : roll(amountText(total))}
              </strong>
            </span>
            <span className="wallet-pocket">
              <svg aria-hidden="true" viewBox="0 0 320 78" preserveAspectRatio="none">
                <path fill="currentColor" d="M0 9 Q0 1 9 2 L85 11 Q160 20 235 11 L311 2 Q320 1 320 9 V58 Q320 78 300 78 H20 Q0 78 0 58Z"/>
                <path fill="none" stroke="white" strokeOpacity=".46" strokeDasharray="3 4" strokeLinecap="round"
                  vectorEffect="non-scaling-stroke" d="M7 10 L85 18 Q160 27 235 18 L313 10 V57 Q313 71 299 71 H21 Q7 71 7 57Z"/>
              </svg>
            {investment?.value != null ? <>
              <small>Available balance · Cash + crypto</small>
              <PriceMove investment={investment}/>
            </> : <>
            <small>{period < 0 ? "Closing balance" : period > 0 ? "Projected balance" :
              investment?.tracked || investment?.excluded ? "Cash only" : "Available balance"}</small>
            <span className="mini-bars" aria-hidden="true">
              {groups.map((value,i) => <i key={i}>
                {!hidden && value > 0 && <i style={{height: Math.max(6, 100 * value / max) + "%"}} />}
              </i>)}
            </span>
            </>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface ChartProps {
  account: Account;
  hidden: boolean;
  month: string;
  day: string;
  chooseDay: (key: string) => void;
}

export function SpendingChart({ account, hidden, month, day, chooseDay }: ChartProps) {
  const [preview, setPreview] = useState("");
  const [showCategories, setShowCategories] = useState(false);
  const daily = dailyExpenses(account.items.filter(item => !item.scheduled), month);
  const max = Math.max(1, ...daily);
  const current = preview.startsWith(month) ? preview : day;
  const index = Number(current.slice(8)) - 1;
  const totals = new Map<string, number>();
  account.items.forEach(({entry, value, scheduled}) => {
    if (!scheduled && entry.kind === "expense") totals.set(entry.category, (totals.get(entry.category) ?? 0) - value);
  });
  const categories = [...totals].sort((a,b) => b[1] - a[1]);
  return (
    <section className="spend-chart">
      <div className="chart-total">
        <h2>Daily spending</h2>
        <small>{current ? dateLabel(parseDateKey(current), {day:"numeric", month:"short"}) : "Monthly total"}</small>
      </div>
      <strong>{hidden ? masked : roll(money(current ? daily[index] : account.spent, account.currency))}</strong>
      <div className="daily-bars" onMouseLeave={() => setPreview("")}>
        {daily.map((amount,i) => {
          const key = month + "-" + String(i + 1).padStart(2, "0");
          return (
            <button key={key} aria-pressed={day === key} aria-label={"Filter " + key +
              (hidden ? "" : ", " + money(amount, account.currency))}
              onMouseEnter={() => setPreview(key)} onFocus={() => setPreview(key)}
              onBlur={() => setPreview("")} onClick={() => chooseDay(key === day ? "" : key)}>
              <i>{!hidden && amount > 0 && <i style={{height: Math.max(5, 100 * amount / max) + "%"}} />}</i>
              <span>{i === 0 || (i+1) % 5 === 0 || (i+1 === daily.length && daily.length < 30) ? i+1 : ""}</span>
            </button>
          );
        })}
      </div>
      {categories.length > 0 && <button className="breakdown-toggle" aria-expanded={showCategories}
        onClick={() => setShowCategories(value => !value)}>
        {showCategories ? "Hide categories" : "View by category"} · {roll(categories.length)}
      </button>}
      {categories.length > 0 && <div className="spend-breakdown" data-open={showCategories}>
        {categories.map(([label,total]) => (
          <div key={label}>
            <span>{label}</span>
            <i>{!hidden && <i style={{width: (100 * total / account.spent) + "%"}} />}</i>
            <b>{hidden ? masked : roll(amountText(total))}</b>
          </div>
        ))}
      </div>}
    </section>
  );
}
