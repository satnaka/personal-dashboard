import { expect, it } from "vitest";
import { calendarTotals, statements, validEntry, type Expense, type Sale } from "./expenses";
import { blankSettings, saleProceeds } from "./investment";
import { replayTrades, unitText } from "./trades";
import { holdings } from "./holdings";
import { accountInvestment, initialMarket, readQuotes } from "./market";

const buy:Expense = {id:"b1",kind:"expense",title:"BTC",category:"Investment",currency:"MYR",date:"2026-01-02",
  amount:80800,investment:{asset:"BTC",fill:{price:"100",units:"2",fee:"2",fx:"4"}},
  revision:1,monthly:false,until:"",method:"Bank",notes:"",reference:""};
const second:Expense = {...buy,id:"b2",date:"2026-02-01",amount:68400,
  investment:{asset:"BTC",fill:{price:"150",units:"1",fee:"2",fx:"4.5"}}};
const sale:Sale = {id:"sell",title:"BTC sale",kind:"sale",date:"2026-02-12",amount:124740,currency:"MYR",
  investment:{asset:"BTC",fill:{units:"1.5",price:"200",fee:"3",fx:"4.2"}},
  method:"Bank",reference:"",notes:"",revision:1};
const today = "2026-02-12";

it("splits fee-inclusive costs by source and credits only the net proceeds, not the profit twice",()=>{
  const other:Expense = {...buy,currency:"SAR",id:"sar"};
  const entries = [sale,second,buy,other];
  expect(entries.every(validEntry)).toBe(true);
  const h = holdings(entries,blankSettings(),today,{BTC:{USD:{price:200,dayAgo:190,updated:0}}});
  expect(h.sales.get("sell")).toMatchObject({cost:177,profit:120,cashCost:74600,cashProfit:50140});
  expect(h).toMatchObject({cost:379,realised:120,value:700,profit:321,fees:4,bought:556});
  const [sar,myr,php] = statements({entries,visible:true},"2026-02",today);
  expect(myr).toMatchObject({opening:-80800,saleIncome:124740,balance:-24460,spent:68400,received:0,paid:0,moneyIn:0});
  expect(sar.balance).toBe(-80800);
  expect(php.balance).toBe(0);
  expect(calendarTotals(entries,"2026-02").has(today)).toBe(false);
  const quotes = readQuotes({bitcoin:{usd:200,myr:900,sar:750,last_updated_at:100}},100000);
  const market = {...initialMarket,quotes};
  expect(accountInvestment(entries,"MYR",today,market).value).toBe(135000);
  expect(accountInvestment(entries,"SAR",today,market).value).toBe(150000);
  expect(statements({entries,visible:true},"2026-03",today)[1].opening).toBe(-24460);
  expect(statements({entries,visible:true},"2026-02","2026-02-02")[1].balance).toBe(-149200);
});

it("closes a losing position without dust and starts a fresh cost on the next buy",()=>{
  const partial:Sale = {...sale,amount:39,investment:{asset:"BTC",fill:{units:"0.1",price:"1",fee:"0.0025",fx:"4"}}};
  const rest:Sale = {...sale,id:"s2",amount:80,investment:{asset:"BTC",fill:{units:"0.2",price:"1",fee:"0",fx:"4"}}};
  const small:Expense = {...buy,amount:121,investment:{asset:"BTC",fill:{units:"0.3",price:"1",fee:"0.0025",fx:"4"}}};
  const trades = [rest,partial,small];
  expect(trades.every(validEntry)).toBe(true);
  const closed = replayTrades(trades);
  expect(closed.invalid).toBeNull();
  expect(closed.realised).toBeCloseTo(-0.005);
  expect(closed.sales.get("s2")?.cashCost).toBe(81);
  expect(closed.lots.get("BTC:MYR")).toMatchObject({units:0n,cashCost:0,cost:0});
  expect(holdings(trades,blankSettings(),today).positions).toHaveLength(0);
  expect(replayTrades([{...buy,date:today,id:"again"},...trades]).lots.get("BTC:MYR")?.cost).toBe(202);
  expect(replayTrades([{...rest,investment:{asset:"BTC",fill:{...rest.investment.fill,units:"0.200000000001"}}},partial,small]).invalid?.id).toBe("s2");
  expect(unitText(1n)).toBe("0.000000000001");
});

it("rejects invalid sale amounts, missing quantities, future buys and overselling a source",()=>{
  const f = sale.investment.fill;
  expect(saleProceeds({...f,fee:"300"})).toBeNull();
  expect(saleProceeds({...f,units:"-1"})).toBeNull();
  expect(validEntry({...sale,amount:sale.amount+1})).toBe(false);
  expect(validEntry({...sale,investment:{asset:"BTC"}})).toBe(false);
  expect(replayTrades([sale,{...buy,date:"2026-03-01"},{...buy,investment:{asset:"BTC"}},
    {...buy,currency:"SAR"},second]).invalid?.id).toBe("sell");
});
