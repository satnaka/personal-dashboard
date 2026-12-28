import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DutyDashboard } from "../src/components/DutyDashboard";
import { offsetMonth, type Ledger } from "../src/lib/expenses";
import { priceUrl } from "../src/lib/market";

let book: Ledger;
beforeEach(() => {
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(new Date(2026,11,24,12));
  book = {entries:[],visible:true};
  vi.stubGlobal("matchMedia", () => ({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
  // jsdom does not implement native dialog actions.
  HTMLDialogElement.prototype.showModal = function() { this.setAttribute("open",""); };
  HTMLDialogElement.prototype.close = function() { this.removeAttribute("open"); };
  vi.stubGlobal("fetch",vi.fn(async (_url: string, init: RequestInit) => {
    if (_url === priceUrl) return Response.json({bitcoin:{last_updated_at:Math.floor(Date.now()/1000),
      sar:100000,sar_24h_change:25,myr:120000,usd:30000}});
    if (!init.body) return Response.json(book);
    const change = JSON.parse(String(init.body));
    if (change.action === "sync-payroll") return Response.json(book);
    if (change.action === "visibility") book.visible = change.visible;
    else if (change.action === "save") {
      change.entry.revision++;
      if (change.entry.kind === "currency-settings") book.view = change.entry;
      else if (change.entry.kind === "carry") {
        book.carry = [change.entry,...(book.carry ?? []).filter(rule=>rule.id !== change.entry.id)];
        if (change.adjustment) {
          change.adjustment.revision++;
          book.funds = [change.adjustment,...(book.funds ?? [])];
        }
      }
      else if (change.entry.kind === "salary-skip") {
        book.skipped=[change.entry];
        book.funds=book.funds?.filter(e=>e.id!==change.entry.id);
      }
      else if (["salary","opening","adjustment"].includes(change.entry.kind)) {
        book.skipped=book.skipped?.filter(e=>e.id!==change.entry.id);
        book.funds = [change.entry,...(book.funds ?? []).filter(e => e.id !== change.entry.id)];
      } else book.entries = [change.entry,...book.entries.filter(e => e.id !== change.entry.id)];
    } else {
      book.entries = book.entries.filter(e => e.id !== change.id);
      book.funds = book.funds?.filter(e => e.id !== change.id);
    }
    return Response.json(change);
  }));
  render(<DutyDashboard user={{username:"demo",displayName:"Test"}} theme="light"
    onThemeChange={vi.fn()} onLogout={vi.fn()} calendar={{shifts:[]}} setCalendar={vi.fn()}
    salary={{totalSalary:12000, basicSalary:8000, currency:"SAR"}} setSalary={vi.fn()} />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.unstubAllGlobals();
});
const click = (name:string) => fireEvent.click(screen.getByRole("button",{name}));
const fill = (label:string | RegExp, value:string) => fireEvent.change(screen.getByLabelText(label),{target:{value}});

it("reconciles current cash and hides an account without exposing owner tools",async()=>{
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  expect(screen.getByRole("button",{name:"Investments"})).toBeDisabled();
  expect(screen.queryByRole("switch",{name:"Include investments"})).toBeNull();
  expect(fetch).not.toHaveBeenCalledWith(priceUrl,expect.anything());
  click("Visible currencies");
  fireEvent.click(screen.getByLabelText("MYR"));
  click("Save currencies");
  await waitFor(()=>expect(screen.queryByRole("button",{name:"MYR expenses"})).toBeNull());
  click("Set available balance");
  fill("Available now (SAR)","471.23");
  click("Save balance");
  await screen.findByText("Balance adjustment");
  expect(screen.getByRole("status")).toHaveTextContent("Money in+SAR 471.23");
  expect(screen.getByRole("button",{name:"SAR expenses"})).toHaveTextContent("471.23");
  click("Refresh expenses");
  expect(await screen.findByRole("button",{name:"SAR expenses"})).toHaveTextContent("471.23");
  expect(screen.queryByRole("button",{name:"MYR expenses"})).toBeNull();
},20000);

it("edits opening cash from the displayed number without making a transaction",async()=>{
  click("Expenses");
  const sar = () => screen.findByRole("button",{name:"SAR expenses"});
  await sar();
  const edit = () => fireEvent.click(screen.getByRole("button",{name:/Edit opening balance/}));
  edit();
  const field = "Opening balance (SAR)";
  expect(screen.getByLabelText(field)).toHaveFocus();
  fill(field,"0.001");
  click("Save opening balance");
  expect(screen.getByRole("alert")).toHaveTextContent("2 decimals");
  fireEvent.keyDown(screen.getByLabelText(field),{key:"Escape"});
  expect(book.carry).toBeUndefined();
  edit();
  fill(field,"450.25");
  fireEvent.keyDown(screen.getByLabelText(field),{key:"Enter"});
  await screen.findByText("Opening balance · Manual");
  expect(await sar()).toHaveTextContent("450.25");
  expect(book.funds).toBeUndefined();
  expect(book.entries).toHaveLength(0);
  click("Refresh expenses");
  expect(await sar()).toHaveTextContent("450.25");
  click("Set available balance");
  expect(screen.getByLabelText("Available now (SAR)")).toHaveValue("450.25");
  fill("Available now (SAR)","500.25");
  click("Save balance");
  await screen.findByText("Balance adjustment");
  expect(book.funds).toMatchObject([{amount:5000}]);
  expect(book.carry?.[0].manualOpening).toBe(45025);
  click("Mask amounts");
  expect(screen.queryByRole("button",{name:/Edit opening balance/})).toBeNull();
  click("Reveal amounts");
  edit();
  fireEvent.click(screen.getByRole("button",{name:/Use last month's balance/}));
  await waitFor(()=>expect(screen.queryByText("Opening balance · Manual")).toBeNull());
  expect(await sar()).toHaveTextContent("50.00");
  expect(book.carry?.[0].includePrevious).toBe(true);
},20000);

it("lets a user choose the opening separately from the final balance",async()=>{
  book.funds=[{kind:"opening",id:"opening:SAR",currency:"SAR",amount:40000,revision:1}];
  click("Expenses");
  const sar = () => screen.findByRole("button",{name:"SAR expenses"});
  await sar();
  click("Refresh expenses");
  expect(await sar()).toHaveTextContent("400.00");
  click("Set available balance");
  const toggle = ()=>fireEvent.click(screen.getByRole("switch",{name:"Include last month's balance"}));
  toggle();
  expect(screen.getByLabelText("Available now (SAR)")).toHaveValue("0.00");
  fill("Available now (SAR)","52.75");
  click("Save balance");
  await screen.findByText("Opening balance · Carry off");
  expect(await sar()).toHaveTextContent("52.75");
  expect(book.funds[0]).toMatchObject({kind:"adjustment",amount:5275,date:"2026-12-24"});
  click("Refresh expenses");
  expect(await sar()).toHaveTextContent("52.75");
  click("Set available balance");
  toggle();
  expect(screen.getByLabelText("Available now (SAR)")).toHaveValue("452.75");
  click("Save balance");
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
  expect(book.funds).toHaveLength(2);
  expect(await sar()).toHaveTextContent("452.75");
},15000);

it("recognises investment expenses, opens the matched purchase, and reverses a deleted debit", async()=>{
  book.investmentsEnabled = true;
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Refresh expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Add expense");
  fill("Name or merchant","Investment BTC");
  expect(screen.getByLabelText("Category")).toHaveValue("Investment");
  fireEvent.click(screen.getByLabelText("Track units and purchase price"));
  fill("Quantity","0.01");
  fill("Unit price (USD)","25000");
  fill("Fee (USD)","2");
  fill("SAR per USD","3.75");
  expect(screen.getByLabelText("Amount")).toHaveValue("945.00");
  click("Save expense");
  const transaction = await screen.findByText("Investment BTC");
  expect(screen.getByRole("status")).toHaveTextContent("Money out−SAR 945.00");
  expect(document.querySelector('[data-coin="₿"]')).toBeInTheDocument();
  const sar = () => screen.getByRole("button",{name:"SAR expenses"});
  expect(sar()).toHaveTextContent("-945.00");
  fireEvent.click(screen.getByLabelText("Include investments"));
  await waitFor(()=>expect(sar()).toHaveAttribute("data-direction","up"));
  expect(fetch).toHaveBeenCalledWith(priceUrl,expect.objectContaining({credentials:"omit",referrerPolicy:"no-referrer"}));
  expect(sar()).toHaveTextContent("55.00");
  expect(sar()).toHaveTextContent("+200.00");
  expect(screen.getByRole("button",{name:"MYR expenses"})).toHaveTextContent("0.00");
  expect(book.view?.includeInvestments).toBe(true);
  click("Mask amounts");
  expect(sar()).not.toHaveAttribute("data-direction");
  expect(sar()).not.toHaveTextContent("55.00");
  click("Reveal amounts");
  await waitFor(()=>expect(sar()).toHaveAttribute("data-direction","up"));
  click("Set available balance");
  expect(screen.getByLabelText("Available now (SAR)")).toHaveValue("-945.00");
  expect(screen.getByRole("dialog")).toHaveTextContent("SAR 55.00");
  click("Close");
  click("Visible currencies");
  fireEvent.click(screen.getByLabelText("PHP"));
  click("Save currencies");
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
  expect(book.view?.includeInvestments).toBe(true);
  fireEvent.click(transaction);
  expect(screen.getByRole("region",{name:"Selected investment"})).toHaveTextContent("SAR 945.00");
  click("Edit");
  click("Delete");
  click("Confirm delete");
  await screen.findByText("Start with a purchase");
  click("Expenses");
  expect(screen.getByRole("button",{name:"SAR expenses"})).toHaveTextContent("0.00");
},20000);

it("keeps a manual price through a delayed quote and switches FX with the original account", async()=>{
  book.investmentsEnabled = true;
  book.entries = (["SAR","PHP"] as const).map(currency=>({
    kind:"expense",category:"Investment",id:currency,date:"2026-11-01",title:"BTC",currency,
    amount:40000,investment:{asset:"BTC",fill:{units:"1",price:"100",fee:"0",fx:"4"}},
    revision:1,monthly:false,until:"",method:"Bank",reference:"",notes:""
  }));
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Refresh expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  const previousFetch = fetch;
  let deliver!:(response:Response)=>void;
  const pending = new Promise<Response>(resolve=>{deliver=resolve;});
  vi.stubGlobal("fetch",(url:string,init:RequestInit)=>url===priceUrl ? pending : previousFetch(url,init));
  click("Investments");
  click("Record sell");
  fill("Sale price per unit (USD)","150");
  deliver(Response.json({bitcoin:{usd:100,sar:375,php:5500,last_updated_at:Date.now()/1000}}));
  await waitFor(()=>expect(screen.getByLabelText("SAR per USD")).toHaveValue("3.75"));
  expect(screen.getByLabelText("Sale price per unit (USD)")).toHaveValue("150");
  fill("Original account","PHP");
  expect(screen.getByLabelText("PHP per USD")).toHaveValue("55");
  expect(screen.getByLabelText("Sale price per unit (USD)")).toHaveValue("150");
  fill("PHP per USD","");
  click("Sell all");
  expect(screen.getByLabelText("PHP per USD")).toHaveValue("");
  expect(screen.getByRole("button",{name:"Save sale"})).toBeDisabled();
  click("Use latest");
  expect(screen.getByRole("dialog")).toHaveTextContent("PHP 5,500.00");
  fill("Sale date","2026-12-20");
  expect(screen.getByLabelText("Sale price per unit (USD)")).toHaveValue("");
  expect(screen.getByLabelText("PHP per USD")).toHaveValue("");
},25000);

it("sells only the original account, shows net IN once, then restores units on deletion",async()=>{
  book.investmentsEnabled=true;
  book.entries = [{kind:"expense",category:"Investment",id:"held",date:"2020-01-01",title:"Initial BTC",
    currency:"MYR",amount:40800,investment:{asset:"BTC",fill:{units:"1",price:"100",fee:"2",fx:"4"}},
    revision:1,monthly:false,until:"",method:"Bank",reference:"",notes:""}];
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Refresh expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Investments");
  click("Record sell");
  expect(screen.getByLabelText("Original account")).toHaveValue("MYR");
  await waitFor(()=>expect(screen.getByLabelText("Sale price per unit (USD)")).toHaveValue("30000"));
  expect(screen.getByLabelText("MYR per USD")).toHaveValue("4");
  fill("MYR per USD","4.2");
  fill("Sale price per unit (USD)","125");
  click("Use latest");
  expect(screen.getByLabelText("Sale price per unit (USD)")).toHaveValue("30000");
  expect(screen.getByLabelText("MYR per USD")).toHaveValue("4");
  fill("Units sold","1.000000000001");
  fill("Sale price per unit (USD)","130");
  fill("Sale fee (USD)","3");
  fill("MYR per USD","4");
  expect(screen.getByRole("button",{name:"Save sale"})).toBeDisabled();
  click("Sell all");
  expect(screen.getByRole("dialog")).toHaveTextContent("MYR 100.00");
  expect(screen.getByRole("dialog")).toHaveTextContent("MYR 508.00");
  click("Save sale");
  await screen.findByText("All positions closed");
  expect(screen.getByRole("status")).toHaveTextContent("Money in+MYR 508.00");
  expect(screen.getByRole("region",{name:"Spot portfolio"})).toHaveTextContent("+$25.00");
  click("Expenses");
  click("MYR expenses");
  click("IN");
  expect(screen.getByRole("button",{name:"MYR expenses"})).toHaveTextContent("100.00");
  fireEvent.click(screen.getByText("BTC sale"));
  click("Edit");
  expect(screen.getByLabelText("Sale price per unit (USD)")).toHaveValue("130");
  expect(screen.queryByText("Use latest")).toBeNull();
  click("Delete");
  click("Confirm delete");
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByText("1 BTC ·", {exact:false})).toBeInTheDocument();
  click("Expenses");
  expect(screen.getByRole("button",{name:"MYR expenses"})).toHaveTextContent("-408.00");
},30000);

it("adds manual money in for any user, edits the source, and reverses only that deposit",async()=>{
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("MYR expenses");
  click("Add money in");
  fill("Amount","125.50");
  fill("Type of money in","Money borrowed");
  fill("Received from","Friend");
  click("Save money in");
  await screen.findByText("Friend");
  expect(screen.getByRole("status")).toHaveTextContent("Money in+MYR 125.50");
  expect(book.entries[0]).toMatchObject({kind:"credit",source:"Money borrowed",currency:"MYR",amount:12550});
  expect(screen.getByRole("button",{name:"SAR expenses"})).toHaveTextContent("0.00");
  click("IN");
  fireEvent.click(screen.getByText("Friend"));
  fill("Type of money in","Debt repaid to me");
  fill("Amount","115.75");
  click("Save changes");
  await screen.findByText(/Debt repaid to me · Bank/);
  expect(screen.getByRole("button",{name:"MYR expenses"})).toHaveTextContent("115.75");
  expect(book.entries).toHaveLength(1);
  fireEvent.click(screen.getByText("Friend"));
  click("Delete");
  click("Confirm delete");
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("button",{name:"MYR expenses"})).toHaveTextContent("0.00");
},20000);

it("previews November pay on December 25 without cash, allows an override, then skips the deleted month",async()=>{
  book.payrollStart="2026-12";
  click("Expenses");
  const sar = () => screen.getByRole("button",{name:"SAR expenses"});
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Refresh expenses");
  await screen.findByText("Auto · November 2026");
  expect(screen.getByText("Due Dec 25")).toBeInTheDocument();
  expect(sar()).not.toHaveTextContent("12,000.00");
  expect(screen.getByText("Salary")).not.toHaveTextContent("IN");
  click("Salary history");
  expect(screen.getByLabelText("Payment date")).toHaveValue("2026-12-25");
  fill("Payment date","2026-12-23");
  fill(/^Amount received/,"11400");
  click("Update payment");
  await screen.findByText("Bal. 11,400.00");
  expect(screen.getAllByText("Salary")).toHaveLength(1);
  expect(sar()).toHaveTextContent("11,400.00");
  click("Delete salary");
  click("Confirm deletion");
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
  click("Refresh expenses");
  await screen.findByText("Skipped");
  expect(screen.queryByText("Salary")).toBeNull();
  click("Record salary");
  fill("Payment date","2026-12-27");
  click("Schedule payment");
  await screen.findByText("Salary");
  expect(book.funds).toHaveLength(1);
  expect(book.funds?.[0]).toMatchObject({date:"2026-12-27",revision:3});
  expect(sar()).toHaveTextContent("0.00");
},25000);

it("shows a single salary IN, cancels safely and deletes it back to zero",async()=>{
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Record salary");
  const date = (screen.getByLabelText("Payment date") as HTMLInputElement).value;
  fill("Payment date",date.slice(0,7)+"-01");
  click("Confirm payment");
  await screen.findByText("Salary");
  click("IN");
  expect(screen.getByText("Salary")).toHaveTextContent("IN");
  expect(screen.getByRole("button",{name:"SAR expenses"})).toHaveTextContent("12,000.00");
  click("Delete salary");
  expect(screen.getByRole("dialog")).toHaveTextContent("Cash balance after deletion: SAR 0.00");
  click("Cancel");
  expect(book.funds).toHaveLength(1);
  click("Delete salary");
  click("Confirm deletion");
  await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
  expect(book.funds).toHaveLength(0);
  expect(screen.queryByText("Salary")).toBeNull();
  expect(screen.getByRole("button",{name:"SAR expenses"})).toHaveTextContent("0.00");
  click("Refresh expenses");
  expect(await screen.findByRole("button",{name:"SAR expenses"})).toHaveTextContent("0.00");
},20000);

it("keeps opening balances separate and records the previous month's actual deposit instead of the estimate", async () => {
  click("Expenses");
  await screen.findByRole("button",{name:"MYR expenses"});
  click("MYR expenses");
  click("Starting balance");
  fill(/^Starting balance \(MYR\)/, "425.75");
  click("Save starting balance");
  await waitFor(() => expect(screen.getByRole("button",{name:"MYR expenses"})).toHaveTextContent("425.75"));
  expect(screen.getByRole("button",{name:"SAR expenses"})).toHaveTextContent("0.00");
  click("Pay summary");
  click("Salary history");
  const date = (screen.getByLabelText("Payment date") as HTMLInputElement).value;
  const workMonth = offsetMonth(date.slice(0,7),-1);
  expect(screen.getByLabelText("Work month")).toHaveValue(workMonth);
  expect(screen.getByLabelText(/^Amount received/)).toHaveValue("12000.00");
  fill("Payment date", date.slice(0,7) + "-01");
  fill(/^Amount received/, "11800.25");
  click("Confirm payment");
  await screen.findByText("Bal. 11,800.25");
  expect(book.funds?.[0]).toMatchObject({kind:"salary",workMonth,amount:1180025,base:1200000});
  click("Next month");
  expect(await screen.findByRole("button",{name:"SAR expenses"})).toHaveTextContent("11,800.25");
  expect(screen.getByRole("button",{name:"MYR expenses"})).toHaveTextContent("425.75");
},20000);

it("keeps Card as a separate expense category and payment method", async () => {
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Add expense");
  const categories = screen.getByLabelText("Category") as HTMLSelectElement;
  expect(Array.from(categories.options, option => option.value))
    .toEqual(expect.arrayContaining(["Gas/Fuel", "Card", "Loan", "Tabby/Tamara"]));
  fill("Category","Card");
  fill("Name or merchant","Statement payment");
  fill("Amount","50");
  click("Save expense");
  const row = await screen.findByRole("button",{name:/Statement payment/});
  expect(book.entries[0]).toMatchObject({category:"Card", method:"Card", amount:5000});
  expect(within(row).getByText("Card")).toBeInTheDocument();
  fireEvent.click(row);
  expect(screen.getByLabelText("Category")).toHaveValue("Card");
  fill("Payment method","Bank");
  click("Save changes");
  await screen.findByText("Card · Bank");
  expect(book.entries).toMatchObject([{category:"Card", method:"Bank", amount:5000}]);
},20000);

it("shows remaining installments, distinguishes projections and stops after the final debit", async () => {
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Add expense");
  const field = "Installment months (optional)";
  expect(screen.queryByLabelText(field)).toBeNull();
  fill("Category","Tabby/Tamara");
  fill("Name or merchant","Laptop");
  fill("Amount","100");
  fill(field,"1.5");
  click("Save expense");
  expect(screen.getByRole("alert")).toHaveTextContent("positive whole number");
  expect(book.entries).toHaveLength(0);
  fill(field,"4");
  expect(screen.getByLabelText("Monthly amount")).toHaveValue("100");
  expect(screen.getByText(/Final payment:/)).toHaveTextContent("Mar 24, 2027");
  expect(screen.queryByLabelText("Repeat monthly")).toBeNull();
  click("Save expense");
  const row = () => screen.findByRole("button",{name:/Laptop/});
  expect(await row()).toHaveTextContent("1/4 paid");
  expect(await row()).toHaveTextContent("3 left");
  expect(await row()).toHaveTextContent("300.00");
  expect(book.entries).toMatchObject([{category:"Tabby/Tamara",monthly:true,until:"2027-03",amount:10000}]);
  click("Mask amounts");
  expect(await row()).not.toHaveTextContent("300.00");
  click("Reveal amounts");
  click("Next month");
  expect(await row()).toHaveTextContent("2/4 projected");
  expect(await row()).toHaveTextContent("2 left");
  click("Next month");
  expect(await row()).toHaveTextContent("1 left");
  click("Next month");
  expect(await row()).toHaveTextContent("Final installment");
  expect(await row()).not.toHaveTextContent("Paid in full");
  click("Next month");
  expect(await screen.findByRole("button",{name:"SAR expenses"})).toHaveTextContent("400.00");
  expect(screen.queryByText("Laptop")).toBeNull();
},30000);

it("edits an existing loan term, shows completion, and can remove the term", async () => {
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Add expense");
  fill("Category","Loan");
  fill("Name or merchant","Car loan");
  fill("Amount","75");
  fill("Date","2026-11-24");
  const field = "Installment months (optional)";
  fill(field,"4");
  click("Save expense");
  const row = () => screen.findByRole("button",{name:/Car loan/});
  expect(await row()).toHaveTextContent("2/4 paid");
  fireEvent.click(await row());
  expect(screen.getByLabelText(field)).toHaveValue("4");
  fill(field,"2");
  click("Save changes");
  expect(await row()).toHaveTextContent("Paid in full");
  expect(book.entries).toMatchObject([{until:"2026-12",revision:2}]);
  fireEvent.click(await row());
  fill(field,"");
  expect(screen.getByLabelText("Repeat monthly")).not.toBeChecked();
  click("Save changes");
  await waitFor(()=>expect(book.entries).toMatchObject([{until:"",monthly:false,revision:3}]));
  expect(await row()).not.toHaveTextContent("Paid in full");
},20000);

it("logs a recurring bill, persists visibility and opens the correct day and currency", async () => {
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Add expense");
  fill("Name or merchant","Internet");
  fill("Amount","123.45");
  fill("Currency","PHP");
  fireEvent.click(screen.getByLabelText("Repeat monthly"));
  click("Save expense");
  await screen.findByText("Internet");
  expect(book.entries[0]).toMatchObject({currency:"PHP", amount:12345, monthly:true});
  click("Next month");
  await screen.findByText("Internet");
  click("Calendar");
  const label = /Expenses on .*PHP 123.45 spent/;
  expect(screen.getByRole("button",{name:label})).toBeInTheDocument();
  click("Hide expenses on calendar");
  await waitFor(() => expect(screen.queryByRole("button",{name:label})).toBeNull());
  expect(book.visible).toBe(false);
  click("Show expenses on calendar");
  fireEvent.click(await screen.findByRole("button",{name:label}));
  expect(screen.getByRole("button",{name:"PHP expenses"})).toHaveAttribute("aria-pressed","true");
  expect(screen.getByText("Internet")).toBeInTheDocument();
},15000);

it("quotes in the selected currency, preserves the manual rate, and accepts an actual receipt instead", async () => {
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Record transfer");
  fill("Sent (SAR)","1000");
  fill("Fee (SAR)","5");
  fill("Recipient","Home");
  fill("Exchange rate","1,17");
  expect(screen.getByLabelText("Amount received")).toHaveValue("1170.00");
  fill("Received in","PHP");
  expect(screen.getByLabelText("Exchange rate")).toHaveValue("");
  expect(screen.getByLabelText("Amount received")).toHaveValue("");
  fill("Exchange rate","15.12345678");
  fill("Sent (SAR)","100");
  expect(screen.getByLabelText("Amount received")).toHaveValue("1512.35");
  click("Save transfer");
  expect(screen.getByRole("button",{name:"Saving"})).toBeDisabled();
  expect(document.querySelector(".transfer-confetti")).toBeNull();
  await screen.findByText("Home",{}, {timeout:3500});
  expect(document.querySelectorAll(".transfer-confetti i")).toHaveLength(80);
  expect(screen.getByRole("status")).toHaveTextContent("−SAR 105.00 → +PHP 1,512.35");
  expect(book.entries[0]).toMatchObject({destination:"PHP", exchangeRate:"15.12345678",received:151235,fee:500});
  click("PHP expenses");
  fireEvent.click(screen.getByText("Home"));
  expect(screen.getByLabelText("Exchange rate")).toHaveValue("15.12345678");
  fill("Amount received","1500");
  expect(screen.getByLabelText("Exchange rate")).toHaveValue("15");
  click("Save changes");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(book.entries).toHaveLength(1);
  expect(book.entries[0]).toMatchObject({received:150000});
  expect(book.entries[0]).not.toHaveProperty("exchangeRate");
},15000);

it("does not celebrate a failed transfer or submit it twice",async()=>{
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Record transfer");
  fill("Sent (SAR)","10");
  fill("Amount received","12");
  fill("Recipient","Test");
  vi.mocked(fetch).mockClear().mockResolvedValueOnce(Response.json({error:"Could not record transfer."},{status:409}));
  const save = screen.getByRole("button",{name:"Save transfer"});
  fireEvent.click(save);
  fireEvent.click(save);
  await screen.findByText("Could not record transfer.");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button",{name:"Save transfer"})).toBeEnabled();
  expect(document.querySelector(".transfer-confetti")).toBeNull();
},15000);

it("updates salary exactly once for a transfer and restores it on deletion", async () => {
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Record salary");
  const date = (screen.getByLabelText("Payment date") as HTMLInputElement).value;
  fill("Payment date",date.slice(0,7) + "-01");
  click("Confirm payment");
  await screen.findByText("Salary");
  click("Record transfer");
  fill("Sent (SAR)","1000");
  fill("Fee (SAR)","5");
  fill("Amount received","1177");
  fill("Recipient","Family");
  click("Save transfer");
  await screen.findByText("Family",{}, {timeout:3500});
  click("Pay summary");
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("SAR 10,995.00");
  expect(dialog).toHaveTextContent("SAR 12,000.00");
  click("Close");
  click("MYR expenses");
  expect(screen.getByText("+1,177.00")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Family"));
  click("Delete");
  click("Confirm delete");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(book.entries).toHaveLength(0);
  click("Pay summary");
  expect(screen.getByRole("dialog")).not.toHaveTextContent("SAR 10,995.00");
},15000);
