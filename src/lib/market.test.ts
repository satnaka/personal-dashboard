import { describe, expect, it } from "vitest";
import { accountInvestment, initialMarket, movement, readQuotes, saleQuote, validFor } from "./market";
import { holdings } from "./holdings";
import { blankSettings } from "./investment";
import { statements, type Expense } from "./expenses";

const today = "2026-12-24", now = Date.parse(today);
const row = {last_updated_at: now/1000, usd:100, myr:400, myr_24h_change:25, sar:375, sar_24h_change:-25, php:5500};
const quotes = readQuotes({ bitcoin: row, ethereum: {...row, myr:80,myr_24h_change:-20} }, now);
const market = {...initialMarket,quotes,status:"ready" as const};
const fill = {units:"0.5", price:"100", fee:"1", fx:"4"};
const buy:Expense = {kind:"expense",id:"a",revision:1,currency:"MYR",date:"2026-10-15",title:"Buy",amount:20400,
  monthly:false,until:"",category:"Investment",reference:"",notes:"",method:"Card",investment:{asset:"BTC",fill}};

describe("live valuations",()=>{
  it("quotes sale price and local currency per USD from a single fresh pair without exponent notation",()=>{
    expect(saleQuote(quotes,"BTC","SAR",now)).toEqual({price:"100",fx:"3.75",updated:now});
    expect(saleQuote(quotes,"BITCOIN","MYR",now)).toMatchObject({price:"100",fx:"4"});
    expect(saleQuote(quotes,"BTC","PHP",now)).toMatchObject({price:"100",fx:"55"});
    expect(saleQuote(quotes,"OTHER","PHP",now)).toMatchObject({price:"",fx:"55"});
    expect(saleQuote(quotes,"BTC","SAR",now+validFor)).toBeNull();
    const tiny = readQuotes({ripple:{...row,usd:0.00000013,sar:0.0000004875}},now);
    expect(saleQuote(tiny,"XRP","SAR",now)).toMatchObject({price:"0.00000013",fx:"3.75"});
    expect(saleQuote({BTC:{USD:quotes.BTC!.USD}},"BTC","MYR",now)).toMatchObject({price:"100",fx:""});
  });
  it("credits only the funding currency, grouping by unit and not mutating cash or plans",()=>{
    const list:Expense[] = [buy, {...buy,currency:"SAR",investment:{asset:"BITCOIN",fill}},
      {...buy,investment:{asset:"ETH",fill}}, {...buy,date:"2026-12-25"}];
    const cash = statements({entries:list,visible:true},today.slice(0,7),today)[1].balance;
    expect(cash).toBe(-40800);
    const myr = accountInvestment(list,"MYR",today,market);
    expect(myr).toMatchObject({value:24000,change:3000,since:"24h"});
    expect(movement(myr)).toBe("up");
    const sar = accountInvestment(list,"SAR",today,market);
    expect(sar).toMatchObject({value:18750,change:-6250});
    expect(movement(sar)).toBe("down");
    expect(accountInvestment(list,"PHP",today,market).value).toBeNull();
    const settings = {...blankSettings(),quotes:[{asset:"BTC",price:12}]};
    expect(holdings([buy],settings,today,quotes).value).toBe(50);
    expect(holdings([buy],settings,today,{}).value).toBeNull();
    expect(settings.quotes[0].price).toBe(12);
    expect(statements({entries:list,visible:true},today.slice(0,7),today)[1].balance).toBe(cash);
  });

  it("compares the same units across refreshes and rounds once per account",()=>{
    const previous = readQuotes({bitcoin:{...row,myr:404}}, now);
    const value = accountInvestment([buy,buy],"MYR",today,{...market,previous});
    expect(value).toMatchObject({value:40000,change:-400,since:"since update"});
    expect(movement(accountInvestment([buy],"MYR",today,{...market,previous:quotes}))).toBeUndefined();
    const tiny = {...buy,investment:{asset:"BTC",fill:{...fill,units:"0.00001"}}};
    expect(accountInvestment([tiny,tiny],"MYR",today,market).value).toBe(1);
  });

  it("rejects stale or broken quotes and never presents a partial basket as complete",()=>{
    for (const time of [now-validFor,now+61_000]) {
      expect(readQuotes({bitcoin:{...row,last_updated_at:time/1000}},now)).toEqual({});
    }
    const bad = readQuotes({bitcoin:{...row,myr:null,usd:"0",php:0,sar_24h_change:-100}},now);
    expect(Object.keys(bad.BTC!)).toEqual(["SAR"]);
    expect(bad.BTC?.SAR?.dayAgo).toBeNull();
    const xrp = {...buy,investment:{asset:"XRP",fill}};
    expect(accountInvestment([buy,xrp],"MYR",today,market)).toMatchObject({tracked:true,value:null,change:null});
    expect(accountInvestment([{...buy,investment:{asset:"BTC"}},{...buy,investment:{asset:"OTHER",fill}}],
      "MYR",today,market)).toMatchObject({tracked:false,value:null,excluded:2});
  });
});
