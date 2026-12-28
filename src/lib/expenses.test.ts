import { describe, expect, it } from "vitest";
import {
  installmentEnd, installmentProgress,
  account, afterTransfers, calendarTotals, convertTransfer, parseAmount, postings, validEntry, statements, type Funding, type Ledger, type SalaryPayment, type Expense, type Transfer
} from "./expenses";

const bill: Expense = {
  kind: "expense", date: "2026-01-31", currency: "SAR", id: "bill", revision: 0, title: "Rent",
  amount: 45250, monthly: true, until: "", category: "Housing", method: "Bank", notes: "", reference: ""
};
const transfer: Transfer = {
  kind: "transfer", date: "2026-02-28", currency: "SAR", id: "t", revision: 0, title: "Family",
  amount: 100000, fee: 500, destination: "MYR", received: 112121, method: "Bank", notes: "", reference: ""
};

describe("personal finances", () => {
  it("only counts finite loan plans and rejects invalid installment lengths", () => {
    for (const input of ["", "0", "-4", "1.5", "4e2", "no", "99999999999999999999"]) {
      expect(installmentEnd(bill.date, input)).toBeNull();
    }
    expect(installmentEnd("9999-12-31", "2")).toBeNull();
    expect(installmentEnd("2026-02-31", "1")).toBeNull();
    expect(installmentEnd("2026-12-31", "1")).toBe("2026-12");
    expect(installmentEnd("2026-12-31", "4")).toBe("2027-03");
    expect(installmentProgress({...bill, until:"2026-04"}, bill.date)).toBeNull();
    expect(installmentProgress({...bill, category:"Loan"}, bill.date)).toBeNull();
    expect(installmentProgress({...bill, category:"Tabby/Tamara", monthly:false}, bill.date)).toBeNull();
  });

  it("posts just four monthly deductions and counts a payment only on the due date", () => {
    const loan: Expense = {...bill, category:"Loan", date:"2027-12-31", amount:10000, until:"2028-03"};
    const ledger = {entries:[loan], visible:true};
    for (const [day, paid] of [
      ["2027-12-30",0], ["2027-12-31",1], ["2028-01-31",2], ["2028-02-28",2],
      ["2028-02-29",3], ["2028-03-30",3], ["2028-03-31",4], ["2028-04-30",4]
    ] as const) {
      expect(installmentProgress(loan,day)).toEqual({total:4,paid,remaining:4-paid,finalDate:"2028-03-31"});
      expect(statements(ledger,day.slice(0,7),day)[0].balance).toBe(0 - paid * loan.amount);
    }
    const days = calendarTotals([loan],"2028-03");
    expect([...days.keys()]).toEqual(["2028-02-29","2028-03-31"]);
    expect(postings([loan],"2028-04")).toEqual([]);
  });

  it("resets only the chosen currency and rolls December activity into January",()=>{
    const ledger:Ledger = {visible:true, entries:[bill, {...transfer,date:"2026-11-28"}],
      funds:[{kind:"opening",currency:"SAR",id:"opening:SAR",amount:40000,revision:1},
        {kind:"salary",currency:"SAR",amount:500000,workMonth:"2026-11",date:"2026-12-25",
          id:"salary:2026-11",revision:1,base:500000,overtime:0,night:0}],
      carry:[{kind:"carry",currency:"SAR",id:"carry:SAR:2026-12",includePrevious:false,month:"2026-12",revision:1}]};
    const dec = statements(ledger,"2026-12","2026-12-24");
    expect(dec[0]).toMatchObject({previousBalance:40000-11*45250-100500,opening:0,balance:0,projected:454750});
    expect(dec[1].balance).toBe(112121);
    const jan = statements(ledger,"2027-01","2027-01-02");
    expect(jan[0]).toMatchObject({opening:454750,balance:454750,projected:409500});
    expect(jan[1].balance).toBe(112121);
  });

  it("posts money in only when due, keeps it out of spending, and recalculates after removing salary",()=>{
    const credit = {kind:"credit",date:"2026-12-15",currency:"SAR",id:"credit",revision:1,title:"Friend",
      amount:45075,method:"Cash",source:"Debt repaid to me",notes:"",reference:""} as const;
    const salary:SalaryPayment = {kind:"salary",workMonth:"2026-11",date:"2026-12-10",currency:"SAR",
      id:"salary:2026-11",revision:1,amount:500000,base:500000,overtime:0,night:0};
    const ledger = {entries:[credit],visible:true};
    expect(statements(ledger,"2026-12","2026-12-14")[0]).toMatchObject({moneyIn:0,balance:0,projected:45075});
    expect(statements({...ledger,funds:[salary]},"2026-12","2026-12-15")[0]).toMatchObject({balance:545075,paid:500000});
    expect(statements(ledger,"2026-12","2026-12-15")[0]).toMatchObject({moneyIn:45075,balance:45075,paid:0,received:0,spent:0});
    expect(statements(ledger,"2027-01","2027-01-01").map(a=>a.balance)).toEqual([45075,0,0]);
    expect(calendarTotals(ledger.entries,"2026-12").size).toBe(0);
  });
  it("rounds quoted rates once to the nearest cent without converting fees", () => {
    expect(convertTransfer(100, "1.005")).toBe(101);
    expect(convertTransfer(100, "1.00499999")).toBe(100);
    expect(convertTransfer(100000, "1.17000000")).toBe(117000);
    expect(convertTransfer(9999999999, "1.00000000")).toBe(9999999999);
    for (const rate of ["", "0", "-1", "1e4", "1.000000001", "12.0.0", "NaN", "100000000"]) {
      expect(convertTransfer(10000, rate)).toBeNull();
    }
    expect(convertTransfer(1, "0.001")).toBeNull();
    expect(convertTransfer(9999999999, "2")).toBeNull();
    expect(validEntry(transfer)).toBe(true);
    expect(validEntry({...transfer, exchangeRate:"1.12121"})).toBe(true);
    expect(validEntry({...transfer, exchangeRate:"1.12122"})).toBe(false);
    expect(validEntry({...transfer, exchangeRate:1.12121})).toBe(false);
  });

  it("projects recurring bills using the original day and an inclusive end", () => {
    const date = (month:string) => postings([bill], month)[0]?.date;
    expect(date("2025-12")).toBeUndefined();
    expect(date("2026-02")).toBe("2026-02-28");
    expect(date("2026-03")).toBe("2026-03-31");
    expect(date("2028-02")).toBe("2028-02-29");
    expect(postings([{...bill, until:"2026-02"}], "2026-02")).toHaveLength(1);
    expect(postings([{...bill, until:"2026-02"}], "2026-03")).toHaveLength(0);
    expect(postings([{...bill, monthly:false}], "2026-02")).toHaveLength(0);
  });

  it("validates dates, currencies and minor units", () => {
    expect(parseAmount("0.10")! + parseAmount("0,2")!).toBe(30);
    for (const text of ["-1", "1.001", "0.5e3", "1,234", "", "NaN", "123456789"]) {
      expect(parseAmount(text)).toBeNull();
    }
    for (const invalid of [
      {...bill, date:"2026-02-29"}, {...bill, amount:0}, {...bill, amount:0.1},
      {...bill, currency:"USD"}, {...bill, until:"2025-11"}, {...transfer, fee:-1},
      {...transfer, destination:"SAR"}, {...transfer, received:0}
    ]) expect(validEntry(invalid)).toBe(false);
  });

  it("deducts SAR and fees only once, isolates destination credits and handles updates and deletion", () => {
    const entries = [bill, transfer, {...bill, currency:"MYR" as const}, {...bill, currency:"PHP" as const}];
    const month = "2026-02";
    const rows = postings(entries, month);
    const sar = account(rows, "SAR");
    expect(sar).toMatchObject({spent:45250, sent:100000, fees:500, received:0});
    expect(afterTransfers(12000, sar)).toBe(1099500);
    expect(account(rows, "MYR")).toMatchObject({received:112121, net:66871, spent:45250});
    expect(account(rows, "PHP")).toMatchObject({received:0, net:-45250, spent:45250});
    expect(calendarTotals(entries, month).get("2026-02-28")).toEqual([
      {currency:"SAR", spent:45250, sent:100500},
      {currency:"MYR", spent:45250, sent:0},
      {currency:"PHP", spent:45250, sent:0}
    ]);
    const edited = postings([{...transfer, amount:200000, destination:"PHP"}], month);
    expect(afterTransfers(12000, account(edited, "SAR"))).toBe(999500);
    expect(account(edited, "PHP").received).toBe(112121);
    for (const items of [postings([bill], month), postings(entries, "2026-03")]) {
      expect(afterTransfers(12000, account(items, "SAR"))).toBe(1200000);
    }
  });
  it("uses the paid date, carries balances through January and isolates each currency", () => {
    const payment: SalaryPayment = {
      kind:"salary", id:"salary:2026-11", workMonth:"2026-11", date:"2026-12-26", currency:"SAR",
      revision:1, amount:500000, base:450000, overtime:40000, night:10000
    };
    const funds: Funding[] = [
      {kind:"opening", id:"opening:SAR", currency:"SAR", amount:80000, revision:1},
      {kind:"opening", id:"opening:MYR", currency:"MYR", amount:30000, revision:1},
      {kind:"opening", id:"opening:PHP", currency:"PHP", amount:2000, revision:1},
      payment
    ];
    const ledger: Ledger = {
      visible:false, funds, entries:[
        {...bill, date:"2026-11-20", amount:10000},
        {...transfer,date:"2026-12-27"},
        {...bill, id:"purchase", date:"2026-12-28", monthly:false, amount:5000},
        {...bill, id:"overseas", date:"2026-12-29", monthly:false, currency:"MYR", amount:7000}
      ]
    };
    const dec = (day:string) => statements(ledger,"2026-12","2026-12-" + day)[0];
    expect(statements(ledger,"2026-11","2026-12-25")[0].balance).toBe(70000);
    expect(dec("25")).toMatchObject({opening:70000, balance:60000, paid:0, projected:454500});
    expect(dec("26").balance).toBe(560000);
    expect(dec("27").balance).toBe(459500);
    expect(dec("31").items.map(r => r.balance)).toEqual([454500,459500,560000,60000]);
    const [sar,myr,php] = statements(ledger,"2027-01","2027-01-31");
    expect(sar).toMatchObject({opening:454500, paid:0, balance:444500});
    expect(myr.balance).toBe(135121);
    expect(php.balance).toBe(2000);
    payment.amount += 10000;
    expect(statements(ledger,"2027-01","2027-01-31")[0].balance).toBe(454500);
    funds.pop();
    expect(statements(ledger,"2027-01","2027-01-31")[0].balance).toBe(-55500);
  });

});
