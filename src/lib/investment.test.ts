import { it, expect } from "vitest";
import { blankSettings, purchaseDebit, simulate, validSettings, type InvestmentSettings } from "./investment";
import { statements, validEntry, type Expense, type Ledger } from "./expenses";
import { holdings } from "./holdings";

const sample: InvestmentSettings = {
  ...blankSettings(), quotes:["BTC","ETH","XRP"].map(asset => ({asset,price:10})),
  plan:{monthly:100,months:2,exit:4,bottom:2,dropPct:50,targetPct:100,weights:[50,30,20],
    targets:[160,160,160],funds:[{balance:25,limit:125,rate:5},{balance:50,limit:200,rate:4}]}
};
const fill = {price:"1000.01", units:"0.0125", fee:"0.5",fx:"4"};
const buy: Expense = {kind:"expense",investment:{asset:"ETH",fill},category:"Investment",currency:"MYR",date:"2027-01-01",
  amount:5200,title:"First buy",reference:"",notes:"",id:"buy",method:"Cash",monthly:false,until:"",revision:1};

it("models three geometric paths, monthly allocation and ASB headroom",()=>{
  const plan = simulate(sample)!;
  expect(plan.schedule).toHaveLength(36);
  expect(plan.schedule.filter(r=>r.buy).map(r=>r.t)).toEqual([2,3]);
  expect(plan.schedule[0].prices.map(series=>series[0])).toEqual([10,40,5]);
  expect(plan.schedule[2].prices[2][0]).toBe(160);
  expect(plan.outcomes[0]).toMatchObject({total:3200,profit:3000,deposits:[100,150],annual:11});
  expect(plan.outcomes[1].total).toBe(600);
  expect(validSettings({...sample,plan:{...sample.plan,bottom:4}})).toBe(false);
  expect(validSettings({...sample,plan:{...sample.plan,weights:[80,80,0]}})).toBe(false);
  expect(simulate({...sample,plan:{...sample.plan!,targets:[1,1,1]}})?.outcomes[0].deposited).toBe(0);
});

it("rounds once, tracks manual quotes and never counts planned buys in current holdings",()=>{
  expect(purchaseDebit(fill)).toBe(5200);
  expect(purchaseDebit({...fill,units:"0"})).toBeNull();
  expect(validEntry(buy)).toBe(true);
  expect(validEntry({...buy,amount:5201})).toBe(false);
  expect(validEntry({...buy,monthly:true})).toBe(false);
  const list = [buy,{...buy,date:"2027-02-01"}];
  const h = holdings(list,sample,"2027-01-31");
  expect(h.scheduled).toBe(1);
  expect(h.value).toBeCloseTo(0.125);
  expect(h.positions[0].average).toBeCloseTo(1040.01);
  expect(holdings(list,blankSettings(),"2027-01-31").profit).toBeNull();
});

it("posts a correction once, then subtracts same-day buys and rolls forward",()=>{
  const ledger:Ledger={entries:[buy],visible:true,order:["buy","adjustment:x"],funds:[
    {id:"adjustment:x",kind:"adjustment",date:"2027-01-01",amount:20000,currency:"MYR",revision:1}
  ]};
  const [sar,myr] = statements(ledger,"2027-01","2027-01-02");
  expect(sar.balance).toBe(0);
  expect(myr).toMatchObject({balance:14800,adjustment:20000,invested:5200,spent:5200});
  expect(myr.items.map(r=>r.balance)).toEqual([14800,20000]);
  expect(statements(ledger,"2027-02","2027-02-02")[1].opening).toBe(14800);
  expect(statements(ledger,"2026-12","2027-02-02")[1].balance).toBe(0);
});
