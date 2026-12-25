import { roll } from "./NumberTicker";
import { useLayoutEffect, useRef, useState } from "react";
import { COINS, scenarios, sensitivity, type DcaPlan, type Simulation } from "../lib/investment";
import { dollars, figure, percent, rm } from "../lib/holdings";

const dateFor = (t:number) => new Date(2027,t-2,1).toLocaleDateString("en-US",{month:"short",year:"numeric"});

interface Props {
  plan:DcaPlan;
  data:Simulation;
  asb:boolean;
  edit:()=>void;
}

export function InvestmentPlan({plan,data,asb,edit}: Props) {
  const [mode,choose] = useState(0);
  const [asset,setAsset] = useState(0);
  const row = data.outcomes[mode];
  return <section className="scenario">
    <header>
      <h2>{asb ? "ASB dividend simulation" : "Monthly investment plan"}</h2>
      <button onClick={edit}>Edit assumptions</button>
    </header>
    <p>{asb ? "Only positive simulated gains flow to ASB, then ASB 2. The monthly figure is an average, not a monthly payout." :
      rm(plan.monthly)+" × "+plan.months+" buys · "+rm(data.capital)+" capital · Exit "+dateFor(plan.exit)}</p>
    <div className="scenario-choice">
      {data.outcomes.map((r,i)=><button key={r.name} aria-pressed={mode===i} onClick={()=>choose(i)}
        aria-label={r.name+" "+rm(asb?r.annual:r.total)+(asb?" annual dividend":" equity")}>
        <span><i data-hue={i}/>{r.name}</span>
        <b>{roll(rm(asb?r.annual:r.total))}</b>
        <small>{asb ? <>Annual · {roll(rm(r.annual/12))} monthly avg.</> : <>Equity · {roll(figure(r.multiple))}× capital</>}</small>
      </button>)}
    </div>
    {asb ? <>
      <dl className="fund-returns">
        <div><dt>Exit profit / loss</dt><dd>{roll(rm(row.profit))}</dd></div>
        <div><dt>Reinvested</dt><dd>{roll(rm(row.deposited))}</dd></div>
        <div><dt>Remaining profit</dt><dd>{roll(rm(row.outside))}</dd></div>
        <div><dt>Monthly average</dt><dd>{roll(rm(row.annual/12))}</dd></div>
      </dl>
      <div className="plan-table"><table>
        <thead><tr><th>Fund</th><th>Room left before</th><th>Deposit</th><th>Rate</th><th>Annual dividend</th></tr></thead>
        <tbody>{plan.funds.map((f,i)=><tr key={i}><th>{i===0 ? "ASB" : "ASB 2"}</th>
          <td>{roll(rm(Math.max(0,f.limit-f.balance)))}</td><td>{roll(rm(row.deposits[i]))}</td>
          <td>{roll(f.rate)}%</td><td>{roll(rm(row.dividends[i]))}</td></tr>)}</tbody>
      </table></div>
      <h2>Dividend sensitivity</h2>
      <p>Same rate for both accounts on the smallest deposit across the three scenarios: {roll(rm(data.minimum))}.</p>
      <div className="plan-table"><table>
        <thead><tr><th>Rate</th><th>Annual</th><th>Monthly average</th></tr></thead>
        <tbody>{sensitivity.map(rate=><tr key={rate}><th>{roll(rate)}%</th>
          <td>{roll(rm(data.minimum*rate/100))}</td><td>{roll(rm(data.minimum*rate/1200))}</td></tr>)}</tbody>
      </table></div>
    </> : <>
      <dl className="fund-returns">
        <div><dt>Profit / loss</dt><dd>{roll(rm(row.profit))}</dd></div>
        <div><dt>Return</dt><dd>{roll(percent(row.profit/data.capital))}</dd></div>
        <div><dt>Target reached</dt><dd>{roll(plan.targetPct)}%</dd></div>
        <div><dt>Drop before recovery</dt><dd>{roll(plan.dropPct)}% · {dateFor(plan.bottom)}</dd></div>
      </dl>
      <div className="plan-table"><table>
        <thead><tr><th>Asset</th><th>Allocation</th><th>Monthly</th><th>Capital</th><th>Exit price</th><th>Equity</th><th>Profit / loss</th></tr></thead>
        <tbody>{COINS.map((a,i)=><tr key={a}><th>{a}</th><td>{roll(plan.weights[i])}%</td>
          <td>{roll(rm(data.contributions[i]))}</td><td>{roll(rm(data.contributions[i]*plan.months))}</td>
          <td>{roll(dollars(data.targets[i],8))}</td><td>{roll(rm(row.equity[i]))}</td>
          <td>{roll(rm(row.equity[i]-data.contributions[i]*plan.months))}</td></tr>)}</tbody>
      </table></div>
      <PricePaths data={data} plan={plan} mode={mode} choose={choose} asset={asset} setAsset={setAsset}/>
      <details>
        <summary>Monthly schedule · 36 months</summary>
        <div className="plan-table"><table>
          <thead><tr><th>Month</th><th>t</th><th>Buy</th>{scenarios.map(n=><th key={n}>{n}</th>)}</tr></thead>
          <tbody>{data.schedule.map(r=><tr key={r.t}><th>{dateFor(r.t)}</th>
            <td>{roll(r.t)}</td><td>{r.buy ? roll(rm(data.contributions[asset])) : "—"}</td>
            {r.prices.map((prices,j)=><td key={j}>{r.t>plan.exit ? "—" : roll(dollars(prices[asset],8))}</td>)}
          </tr>)}</tbody>
        </table></div>
      </details>
    </>}
    <p>Simulation only. Fixed FX, excluding fees, tax and slippage. No trades, dividends or cash entries are created.</p>
  </section>;
}

function PricePaths({data,plan,mode,choose,asset,setAsset}: {
  data:Simulation;plan:DcaPlan;mode:number;choose:(index:number)=>void;asset:number;setAsset:(index:number)=>void;
}) {
  const rows = data.schedule.slice(0,plan.exit-1);
  const [step,setStep] = useState<number | null>(null);
  const index = Math.min(step ?? plan.months-1,rows.length-1);
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const viewport = scroll.current;
    if (!viewport) return;
    function centre() {
      if (viewport) viewport.scrollLeft = (index+.5)*viewport.scrollWidth/rows.length - viewport.clientWidth/2;
    }
    if (step === null) centre();
    window.addEventListener("resize",centre);
    return ()=>window.removeEventListener("resize",centre);
  },[index,rows.length,step]);
  const row = rows[index];
  const names = ["Flat","Steady","Dip"];
  const prices = (j:number)=>rows[j].prices.map(p=>p[asset]);
  const values = prices(index);
  const end = data.targets[asset];
  const max = Math.max(...rows.flatMap((_,j)=>prices(j)));
  const height = (n:number)=> Math.max(1,90*n/max)+"%";
  const usd = (n:number) => "$"+figure(n,n<1 ? 6 : 2);
  const phase = (i:number)=>rows[i].buy ? "Buy" : "Hold";
  return <section className="forecast" aria-label="Price paths">
    <header>
      <h2>Price paths <small>USD</small></h2>
      <div className="segments" role="group" aria-label="Asset for price paths">
        {COINS.map((name,i)=><button key={name} onClick={()=>setAsset(i)} aria-pressed={i===asset}>{name}</button>)}
      </div>
      <div className="segments" role="group" aria-label="Price scenario">
        {names.map((name,i)=><button key={name} title={scenarios[i]} onClick={()=>choose(i)} aria-pressed={i===mode}>{name}</button>)}
      </div>
    </header>
    <div className="forecast-body">
      <div className="forecast-reading">
        <div><strong>{roll(usd(values[mode]))}</strong>
          <small>{COINS[asset]} · {dateFor(row.t)} · {phase(index)} · {scenarios[mode]}</small>
        </div>
        <span>Range {roll(usd(Math.min(...values)))} – {roll(usd(Math.max(...values)))}</span>
      </div>
      <div className="forecast-scroll" ref={scroll}>
        <div className="forecast-bars" style={{minWidth:rows.length*19}}>
          {rows.map((r,j)=>{
            const pricesAt = prices(j);
            const price = pricesAt[mode];
            const lastBuy = j===plan.months-1;
            const label = dateFor(r.t);
            return <button key={r.t} aria-label={label+", "+phase(j)+", "+usd(price)}
              aria-pressed={index===j} data-buy={r.buy}
              onPointerEnter={e=>{if (e.pointerType==="mouse") setStep(j);}}
              onClick={()=>setStep(j)} onFocus={()=>setStep(j)}
              onKeyDown={e=>{
                if (!["ArrowRight","ArrowLeft"].includes(e.key)) return;
                e.preventDefault();
                const target = e.key==="ArrowRight" ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
                if (target instanceof HTMLButtonElement) target.focus();
              }}>
              <span className="band" style={{height:height(Math.max(...pricesAt))}}/>
              <span className="bar" style={{height:height(price)}}/>
              {lastBuy && <span className="buy-marker" data-edge={j < 2 ? "start" : j >= rows.length-2 ? "end" : ""}>
                <b>Last buy</b></span>}
              {(j===0 || j===rows.length-1 || (j%Math.max(4,Math.ceil(rows.length/6))===0 && rows.length-j>3)) &&
                <small>{label.replace(" 20"," ’")}</small>}
            </button>;
          })}
        </div>
      </div>
      <dl>
        {scenarios.map((name,j)=><div key={name} data-chosen={j===mode}>
          <dt>{name}</dt><dd>{roll(usd(values[j]))}</dd>
        </div>)}
      </dl>
      <small>Simulated prices · Pale bars show the highest scenario. Exit target: {roll(usd(end))} in {dateFor(plan.exit)}.
        {mode===0 && " Flat shows the buy price before the exit jump."}</small>
    </div>
  </section>;
}
