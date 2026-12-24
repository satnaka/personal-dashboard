// Quotes in USD, cash in the chosen account's currency. Keep fractional fills
// as entered, and round only the final cash debit to the account's minor unit.
export interface Fill {
  price: string;
  units: string;
  fee: string;
  fx: string;
}
export interface Purchase {
  asset: string;
  fill?: Fill;
}
export const COINS = ["BTC", "ETH", "XRP"] as const;
export type Coin = typeof COINS[number];
export interface DcaPlan {
  monthly: number;
  months: number;
  exit: number;
  targetPct: number;
  dropPct: number;
  bottom: number;
  targets: number[];
  weights: number[];
  funds: { limit: number; balance: number; rate: number }[];
}
export interface InvestmentSettings {
  id: "invest:settings";
  kind: "investment-settings";
  revision: number;
  quotes: { asset: string; price: number }[];
  myrRate: number;
  plan: DcaPlan | null;
}
export function blankSettings(): InvestmentSettings {
  return { id:"invest:settings", kind:"investment-settings", revision:0, quotes:[], myrRate:0, plan:null };
}
export function validAsset(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z0-9][A-Z0-9 ._-]{0,19}$/.test(value) && value === value.trim();
}
function exact(value: unknown) {
  if (typeof value !== "string" || !/^\d{1,10}(?:\.\d{1,12})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return { n: BigInt(whole + fraction), d: 10n ** BigInt(fraction.length) };
}
function tradeAmount(fill: Fill, sell: boolean) {
  const p = exact(fill.price), u = exact(fill.units), f = exact(fill.fee), x = exact(fill.fx);
  if (!p?.n || !u?.n || !x?.n || !f) return null;
  const numerator = (p.n * u.n * f.d + (sell ? -f.n : f.n) * p.d * u.d) * x.n * 100n;
  if (numerator <= 0n) return null;
  const denominator = p.d * u.d * f.d * x.d;
  const cents = Number((numerator + denominator / 2n) / denominator);
  return cents > 0 && cents < 10_000_000_000 ? cents : null;
}
export const purchaseDebit = (fill:Fill) => tradeAmount(fill,false);
export const saleProceeds = (fill:Fill) => tradeAmount(fill,true);
export function validPurchase(value: Purchase | undefined, amount: number) {
  return !!value && validAsset(value.asset) &&
    (value.fill === undefined || (!!value.fill && purchaseDebit(value.fill) === amount));
}

const range = (x: number, min: number, max = 1e10) => Number.isFinite(x) && x >= min && x <= max;
const positive = (x: number) => range(x, 1e-12);
const whole = (n: number, min: number, max: number) => Number.isInteger(n) && range(n,min,max);
const prices = (s: InvestmentSettings) => COINS.map(asset => s.quotes.find(q => q.asset === asset)?.price);
const sum = (values: number[]) => values.reduce((a,b) => a+b,0);

export function validSettings(value: unknown): value is InvestmentSettings {
  if (!value || typeof value !== "object") return false;
  const s = value as InvestmentSettings;
  if (s.id !== "invest:settings" || s.kind !== "investment-settings" || !whole(s.revision,0,1e9)
    || !range(s.myrRate,0,1e6) || !Array.isArray(s.quotes) || s.quotes.length > 80
    || !s.quotes.every(q => q && validAsset(q.asset) && positive(q.price))
    || new Set(s.quotes.map(q => q.asset)).size !== s.quotes.length) return false;
  const p = s.plan;
  if (p === null) return true;
  return !!p && prices(s).every(Boolean) && range(p.monthly,0.01,1e8)
    && whole(p.months,1,36) && whole(p.exit,p.months+1,37) && whole(p.bottom,1,p.exit-1)
    && range(p.targetPct,0.01,100) && range(p.dropPct,0,99.99)
    && Array.isArray(p.targets) && p.targets.length === 3 && p.targets.every(positive)
    && Array.isArray(p.weights) && p.weights.length === 3 && p.weights.every(w => range(w,0,100))
    && Math.abs(sum(p.weights)-100) < 1e-8
    && Array.isArray(p.funds) && p.funds.length === 2 &&
    p.funds.every(f => f && range(f.limit,0) && range(f.balance,0) && range(f.rate,0,100));
}

export const scenarios = ["Flat then jump", "Steady growth", "Dip then recover"];
export const sensitivity = [4.5,5,5.5,5.75,6];

// Jadual!C2:C37 counts January 2027 as t=2, not t=1. Only months
// marked for buying contribute to the exit calculation (Simulasi!B25:D27).
export function simulate(s: InvestmentSettings) {
  const p = s.plan;
  if (!p || !validSettings(s)) return null;
  const spot = prices(s) as number[];
  const targets = p.targets.map(price => price * p.targetPct / 100);
  const contributions = p.weights.map(w => p.monthly * w / 100);
  const capital = p.monthly * p.months;
  const schedule = Array.from({length:36}, (_, i) => {
    const t = i+2;
    const steady = spot.map((price,j) => price * (targets[j]/price) ** (t/p.exit));
    const dip = spot.map((price,j) => {
      const low = price * (1-p.dropPct/100);
      return t <= p.bottom ? price * (low/price)**(t/p.bottom)
        : low * (targets[j]/low)**((t-p.bottom)/(p.exit-p.bottom));
    });
    return { t, buy:i < p.months, prices:[spot,steady,dip] };
  });
  const outcomes = scenarios.map((name,i) => {
    const equity = targets.map((target,j) => sum(schedule.filter(row => row.buy)
      .map(row => contributions[j] * target / row.prices[i][j])));
    const total = sum(equity);
    const profit = total - capital;
    let remaining = profit;
    const deposits = p.funds.map(f => {
      const deposit = Math.max(0, Math.min(remaining,f.limit-f.balance));
      remaining -= deposit;
      return deposit;
    });
    const dividends = deposits.map((value,j) => value * p.funds[j].rate / 100);
    return {name, equity, total, profit, multiple:total/capital, deposits, dividends,
      outside:Math.max(0,remaining), annual:sum(dividends), deposited:sum(deposits)};
  });
  return {capital, contributions, targets, schedule, outcomes,
    minimum:Math.min(...outcomes.map(row => row.deposited))};
}
export type Simulation = NonNullable<ReturnType<typeof simulate>>;
