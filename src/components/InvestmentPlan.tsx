import { useState } from "react";
import { COINS, scenarios, sensitivity, type DcaPlan, type Simulation } from "../lib/investment";
import { dollars, figure, percent, quantity, rm } from "../lib/holdings";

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
      {data.outcomes.map((r,i)=><button key={r.name} aria-pressed={mode===i} onClick={()=>choose(i)}>
        <span><i data-hue={i}/>{r.name}</span>
        <b>{rm(asb?r.annual:r.total)}</b>
        <small>{asb ? "Annual · "+rm(r.annual/12)+" monthly avg." : "Equity · "+figure(r.multiple)+"× capital"}</small>
      </button>)}
    </div>
    {asb ? <>
      <dl className="fund-returns">
        <div><dt>Exit profit / loss</dt><dd>{rm(row.profit)}</dd></div>
        <div><dt>Reinvested</dt><dd>{rm(row.deposited)}</dd></div>
        <div><dt>Remaining profit</dt><dd>{rm(row.outside)}</dd></div>
        <div><dt>Monthly average</dt><dd>{rm(row.annual/12)}</dd></div>
      </dl>
      <div className="plan-table"><table>
        <thead><tr><th>Fund</th><th>Room left before</th><th>Deposit</th><th>Rate</th><th>Annual dividend</th></tr></thead>
        <tbody>{plan.funds.map((f,i)=><tr key={i}><th>{i===0 ? "ASB" : "ASB 2"}</th>
          <td>{rm(Math.max(0,f.limit-f.balance))}</td><td>{rm(row.deposits[i])}</td>
          <td>{f.rate}%</td><td>{rm(row.dividends[i])}</td></tr>)}</tbody>
      </table></div>
      <h2>Dividend sensitivity</h2>
      <p>Same rate for both accounts on the smallest deposit across the three scenarios: {rm(data.minimum)}.</p>
      <div className="plan-table"><table>
        <thead><tr><th>Rate</th><th>Annual</th><th>Monthly average</th></tr></thead>
        <tbody>{sensitivity.map(rate=><tr key={rate}><th>{rate}%</th>
          <td>{rm(data.minimum*rate/100)}</td><td>{rm(data.minimum*rate/1200)}</td></tr>)}</tbody>
      </table></div>
    </> : <>
      <dl className="fund-returns">
        <div><dt>Profit / loss</dt><dd>{rm(row.profit)}</dd></div>
        <div><dt>Return</dt><dd>{percent(row.profit/data.capital)}</dd></div>
        <div><dt>Target reached</dt><dd>{plan.targetPct}%</dd></div>
        <div><dt>Drop before recovery</dt><dd>{plan.dropPct}% · {dateFor(plan.bottom)}</dd></div>
      </dl>
      <div className="plan-table"><table>
        <thead><tr><th>Asset</th><th>Allocation</th><th>Monthly</th><th>Capital</th><th>Exit price</th><th>Equity</th><th>Profit / loss</th></tr></thead>
        <tbody>{COINS.map((a,i)=><tr key={a}><th>{a}</th><td>{plan.weights[i]}%</td>
          <td>{rm(data.contributions[i])}</td><td>{rm(data.contributions[i]*plan.months)}</td>
          <td>{dollars(data.targets[i],8)}</td><td>{rm(row.equity[i])}</td>
          <td>{rm(row.equity[i]-data.contributions[i]*plan.months)}</td></tr>)}</tbody>
      </table></div>
      <header><h2>Price paths · USD</h2>
        <div className="flow-filters">{COINS.map((a,i)=><button key={a} onClick={()=>setAsset(i)}
          aria-pressed={asset===i}>{a}</button>)}</div>
      </header>
      <PricePaths data={data} plan={plan} mode={mode} asset={asset}/>
      <details>
        <summary>Monthly schedule · 36 months</summary>
        <div className="plan-table"><table>
          <thead><tr><th>Month</th><th>t</th><th>Buy</th>{scenarios.map(n=><th key={n}>{n}</th>)}</tr></thead>
          <tbody>{data.schedule.map(r=><tr key={r.t}><th>{dateFor(r.t)}</th>
            <td>{r.t}</td><td>{r.buy ? rm(data.contributions[asset]) : "—"}</td>
            {r.prices.map((prices,j)=><td key={j}>{r.t>plan.exit ? "—" : dollars(prices[asset],8)}</td>)}
          </tr>)}</tbody>
        </table></div>
      </details>
    </>}
    <p>Simulation only. Fixed FX, excluding fees, tax and slippage. No trades, dividends or cash entries are created.</p>
  </section>;
}

function PricePaths({data,plan,mode,asset}: {data:Simulation;plan:DcaPlan;mode:number;asset:number}) {
  const [step,setStep] = useState(plan.months-1);
  const rows = data.schedule.slice(0,plan.exit-1);
  const i = Math.min(step,rows.length-1);
  const price = (j:number,series:number) => rows[j].prices[series][asset];
  const max = Math.max(...rows.flatMap(r=>r.prices.map(p=>p[asset])));
  const x = (j:number) => 5+990*j/Math.max(rows.length-1,1);
  const y = (p:number) => 144-136*p/max;
  return <div className="price-paths">
    <div className="path-readout"><b>{dateFor(rows[i].t)} · {rows[i].buy ? "Buy" : "Hold"}</b>
      {scenarios.map((name,k)=><span key={name}><i data-hue={k}/>{name} <b>{quantity(price(i,k))}</b></span>)}
    </div>
    <svg viewBox="0 0 1000 175" preserveAspectRatio="none" aria-hidden="true">
      {[0,1,2,3].map(j=><path key={j} d={"M0 "+(144-j*44)+" H1000"} stroke="var(--line)"/>)}
      {scenarios.map((name,k)=><polyline key={name} data-hue={k} opacity={mode===k ? 1 : 0.55}
        stroke="var(--hue)" strokeWidth={mode===k ? 2.6 : 1.6} fill="none" vectorEffect="non-scaling-stroke"
        points={rows.map((_,j)=>x(j)+","+y(price(j,k))).join(" ")} />)}
      {rows.map((r,j)=><rect key={r.t} x={x(j)-4} width="8" y="158" height="12" rx="3"
        fill={r.buy?"var(--blue)":"var(--line)"} />)}
      <path stroke="var(--text)" strokeDasharray="3 4" d={"M"+x(i)+" 2 V172"}/>
    </svg>
    <input aria-label="Inspect month" type="range" min="0" max={rows.length-1} value={i}
      aria-valuetext={dateFor(rows[i].t)} onChange={e=>setStep(Number(e.target.value))}/>
    <div className="path-labels"><small>Jan 2027</small><small>Blue ticks · buys</small><small>{dateFor(plan.exit)}</small></div>
    <small>Flat path shows the assumed buy price before the jump at exit.</small>
  </div>;
}
