import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PortfolioTable } from "../src/components/PortfolioTable";
import { InvestmentPlan } from "../src/components/InvestmentPlan";
import { blankSettings, simulate, type InvestmentSettings } from "../src/lib/investment";
import { holdings } from "../src/lib/holdings";
import { historyPoints, priceTrend } from "../src/lib/useHistory";
import { initialMarket, readQuotes } from "../src/lib/market";
import type { Expense } from "../src/lib/expenses";

const settings:InvestmentSettings = {...blankSettings(),quotes:["BTC","ETH","XRP"].map(asset=>({asset,price:20})),
  plan:{months:4,exit:13,monthly:700,dropPct:25,bottom:5,targetPct:75,weights:[60,20,20],
    targets:[75,40,10],funds:[{limit:3000,rate:3,balance:0},{limit:2000,rate:4,balance:0}]}};
const click = (name:string)=>fireEvent.click(screen.getByRole("button",{name}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it("rejects broken histories instead of drawing fake returns",()=>{
  const now = Date.now();
  const quotes = historyPoints([[now-3600000,80],[now-86400000,50],null,[now,"0"],[now,0]],now);
  expect(priceTrend(quotes,1,{price:100,updated:now})).toEqual({samples:[50,80,100],change:1});
  expect(priceTrend(quotes,7,{price:100,updated:now})).toBeNull();
  expect(priceTrend(quotes,1)).toBeNull();
});

it("separates spot market movement from personal P/L and preserves masking, sorting and buy shortcuts",()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({prices:[]})));
  const now = Date.now();
  const tick = {last_updated_at:Math.floor(now/1000),usd:100,usd_24h_change:-5};
  const quotes = readQuotes({bitcoin:tick,ethereum:{...tick,usd:150}},now);
  const buys = ["BTC","ETH"].map((asset,i):Expense=>({id:String(i),revision:1,kind:"expense",category:"Investment",
    title:asset,amount:20400,date:"2026-01-01",method:"Bank",reference:"",notes:"",monthly:false,until:"",currency:"MYR",
    investment:{asset,fill:{units:"1",price:"50",fee:"1",fx:"4"}}}));
  const book = holdings(buys,settings,"2026-12-24",quotes);
  const props = {book,market:{...initialMarket,quotes},prices:vi.fn(),add:vi.fn(),sell:vi.fn(),log:vi.fn(),hidden:false};
  const {rerender} = render(<PortfolioTable {...props}/>);
  const spot = screen.getByRole("region",{name:"Spot portfolio"});
  expect(spot).toHaveTextContent("+$148.00");
  expect(spot).not.toHaveTextContent(/staking|rewards|APY|claim/i);
  click("Record BTC buy");
  expect(props.add).toHaveBeenCalledWith("BTC");
  click("Table");
  click("1D");
  const table = screen.getByRole("table");
  expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Ethereum");
  expect(table).toHaveTextContent("-5.00%");
  click("Market value");
  expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Bitcoin");
  rerender(<PortfolioTable {...props} hidden/>);
  expect(spot).not.toHaveTextContent(/\$148|\$250|5.00%/);
  rerender(<PortfolioTable {...props} book={holdings(buys,settings,"2026-12-24",{})} market={initialMarket}/>);
  expect(spot).not.toHaveTextContent("$250.00");
});

it("rolls changed quote digits in place, including moves across a dollar boundary",()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({prices:[]})));
  const now = Date.now();
  const view = (usd:number,hidden=false) => {
    const quotes = readQuotes({ripple:{usd,last_updated_at:Math.floor(now/1000)}},now);
    return <PortfolioTable book={holdings([],settings,"2026-12-24",quotes)} market={{...initialMarket,quotes}}
      prices={vi.fn()} add={vi.fn()} sell={vi.fn()} log={vi.fn()} hidden={hidden}/>;
  };
  const {rerender} = render(view(0.987654));
  const price = screen.getByText("$0.987654");
  const units = price.querySelector(".reels i:not([data-mark])") as HTMLElement;
  expect(units.style.getPropertyValue("--step")).toBe("0");
  rerender(view(1.23));
  expect(screen.getByText("$1.23")).toBe(price);
  expect(units).toBeInTheDocument();
  expect(units.style.getPropertyValue("--step")).toBe("-1");
  rerender(view(0.901234));
  expect(screen.getByText("$0.901234")).toBe(price);
  expect(units.style.getPropertyValue("--step")).toBe("0");
  rerender(view(0.901234,true));
  expect(price).not.toBeInTheDocument();
});

it("keeps the forecast linked to the selected asset, month and DCA scenario",()=>{
  render(<InvestmentPlan data={simulate(settings)!} plan={settings.plan!} asb={false} edit={vi.fn()}/>);
  const plot = screen.getByRole("region",{name:"Price paths"});
  const buttons = within(plot);
  fireEvent.click(buttons.getByRole("button",{name:"XRP"}));
  click("Dip");
  expect(plot).toHaveTextContent("XRP · Apr 2027 · Buy · Dip then recover");
  fireEvent.click(buttons.getByRole("button",{name:/Dec 2027, Hold/}));
  expect(plot).toHaveTextContent("XRP · Dec 2027 · Hold");
  expect(plot).toHaveTextContent("Exit target: $7.50");
  expect(screen.getByRole("button",{name:/Dip then recover MYR/})).toHaveAttribute("aria-pressed","true");
});
