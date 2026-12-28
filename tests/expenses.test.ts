// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { statements, type Ledger } from "../src/lib/expenses";
import { createDefaultDashboardState } from "../src/lib/dashboardState";
import { generateShiftPattern } from "../src/lib/duty";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { onRequest } from "../functions/api/expenses";
import { createStoredSession, type DashboardEnv, type PreparedStatement } from "../functions/_shared";

let db: DatabaseSync;
let env: DashboardEnv;
let keys: string[];
const entry = {kind:"expense", currency:"MYR", date:"2026-03-22", monthly:true, until:"",
  id:"series", revision:0, title:"Rent", method:"Cash", reference:"", amount:99900, notes:"", category:"Housing"};

beforeEach(async () => {
  db = new DatabaseSync(":memory:");
  for (const name of ["0001_dashboard_state","0002_email_codes","0003_retire_password_access","0004_expenses"]) {
    db.exec(readFileSync("migrations/" + name + ".sql", "utf8"));
  }
  db.exec("INSERT INTO users VALUES (1,'one','Test','','','2026'), (2,'two','Test','','','2026')");
  env = {DB:{ prepare(sql) {
    const statement = db.prepare(sql);
    let args: Record<string, number | string | null> = {};
    return {
      bind(...values) {
        args = Object.fromEntries(values.map((value,i) => ["?" + (i+1), value]));
        return this;
      },
      async run() { return statement.run(args); },
      async first<T>() { return (statement.get(args) ?? null) as T | null; },
      async all<T>() { return {results: statement.all(args) as T[]}; }
    } as PreparedStatement;
  }}};
  keys = ["", await createStoredSession(env,1), await createStoredSession(env,2)];
});

afterEach(() => {vi.restoreAllMocks();db.close();});

function request(id: number, change?: object, month = "2026-03", owner = id === 1 ? "one" : "two") {
  const headers = {
    "Content-Type": "application/json", Cookie: "personal_dashboard_session=" + keys[id],
    "X-Dashboard-User": owner, Origin: "https://example.com"
  };
  return onRequest({env, waitUntil() {}, request: new Request("https://example.com/api/expenses?month=" + month, {
    method: change ? "POST" : "GET", headers, body: change ? JSON.stringify(change) : undefined
  })});
}

describe("authenticated expense records", () => {
  it("carries exactly four installments into the archive, even after reloading or editing", async () => {
    const loan = {...entry, category:"Loan", amount:10000, date:"2026-12-31", until:"2027-03"};
    const save = (record:object) => request(1, {action:"save",entry:record}, "2026-12");
    const balance = async (month:string) => {
      const ledger:Ledger = await (await request(1,undefined,month)).json();
      return statements(ledger,month,month+"-31")[1].balance;
    };
    expect((await save(loan)).status).toBe(200);
    expect((await save(loan)).status).toBe(409);
    expect(await balance("2027-02")).toBe(-30000);
    expect(await balance("2027-04")).toBe(-40000);
    expect(await balance("2028-01")).toBe(-40000);
    expect((await save({...loan,revision:1,until:"2027-01"})).status).toBe(200);
    expect(await balance("2028-01")).toBe(-20000);
    expect((await request(1,{action:"remove",id:loan.id,revision:2})).status).toBe(200);
    expect(await balance("2028-01")).toBe(0);
  });

  it.each(["Gas/Fuel", "Card", "Loan", "Tabby/Tamara"])("saves and reloads %s as an expense", async category => {
    const expense = {...entry, category, method:"Bank", monthly:category === "Loan" || category === "Tabby/Tamara"};
    expect((await request(1, {action:"save", entry:expense})).status).toBe(200);
    const ledger: Ledger = await (await request(1)).json();
    expect(ledger.entries).toEqual([{...expense, revision:1}]);
    expect(statements(ledger, "2026-03", "2026-03-31")[1]).toMatchObject({spent:expense.amount, balance:-expense.amount});
    expect(statements(ledger, "2026-04", "2026-04-30")[1].spent).toBe(expense.monthly ? expense.amount : 0);
  });

  it("replaces a month's opening once, including across archived years, and can resume carry",async()=>{
    const rule = {id:"carry:MYR:2026-03",kind:"carry",currency:"MYR",month:"2026-03",revision:0,includePrevious:false};
    const save = (record:object)=>request(1,{action:"save",entry:record});
    const load = async(month:string,id=1):Promise<Ledger>=>(await request(id,undefined,month)).json();
    const at = async(month:string)=>statements(await load(month),month,month+"-31")[1];
    for (const manualOpening of [null,"50",0.1,1e10,-1e10]) {
      expect((await save({...rule,manualOpening})).status).toBe(400);
    }
    expect((await save({...rule,includePrevious:true,manualOpening:200})).status).toBe(400);
    expect((await save({kind:"opening",id:"opening:MYR",currency:"MYR",amount:20000,revision:0})).status).toBe(200);
    expect((await save({...entry,amount:1000,date:"2026-02-10",until:"2026-04"})).status).toBe(200);
    expect((await save({...rule,manualOpening:15000})).status).toBe(200);
    expect((await save({...rule,manualOpening:35000})).status).toBe(409);
    expect(await at("2026-02")).toMatchObject({opening:20000,balance:19000});
    const march = await at("2026-03");
    expect(march).toMatchObject({previousBalance:19000,opening:15000,spent:1000,balance:14000,adjustment:0});
    expect(march.items.map(row=>row.balance)).toEqual([14000]);
    expect(await at("2027-01")).toMatchObject({opening:13000});
    expect((await save({...rule,revision:1,manualOpening:-500})).status).toBe(200);
    expect(await at("2027-01")).toMatchObject({opening:-2500});
    expect((await load("2026-03",2)).carry).toBeUndefined();
    expect((await save({...rule,revision:2,includePrevious:true})).status).toBe(200);
    expect(await at("2027-01")).toMatchObject({opening:17000});
  });
  it("clips archived recurring bills and the two sides of transfers independently",async()=>{
    const save = (e:object,adjustment?:object)=>request(1,{action:"save",entry:e,adjustment});
    const ledger = async (month:string,id=1):Promise<Ledger> => (await request(id,undefined,month)).json();
    const rule = {kind:"carry",currency:"MYR",month:"2026-03",id:"carry:MYR:2026-03",revision:0,includePrevious:false};
    const difference = {kind:"adjustment",id:"adjustment:one",currency:"MYR",date:"2026-03-23",amount:800,revision:0};
    const old = {kind:"transfer",id:"transfer",date:"2026-01-04",title:"Home",revision:0,
      currency:"SAR",amount:10000,fee:500,received:12000,destination:"MYR",method:"Bank",notes:"",reference:""};
    expect((await save(old)).status).toBe(200);
    expect((await save({...entry,amount:100,date:"2026-01-31",until:"2026-04"})).status).toBe(200);
    expect((await save(rule,{...difference,currency:"SAR"})).status).toBe(400);
    expect((await save(rule,{...difference,date:"2026-04-01"})).status).toBe(400);
    expect((await save({...rule,id:"carry:PHP:2026-03"})).status).toBe(400);
    expect((await save(rule,difference)).status).toBe(200);
    expect((await save({...rule,includePrevious:true},{...difference,id:"adjustment:two"})).status).toBe(409);
    const restore = {...rule,includePrevious:true,revision:1};
    expect((await save(restore,difference)).status).toBe(409);
    const march = await ledger("2026-03");
    expect(march.funds).toHaveLength(1);
    expect(statements(march,"2026-03","2026-08-01")[1]).toMatchObject({previousBalance:11800,opening:0,balance:700});
    const august = async()=>statements(await ledger("2026-08"),"2026-08","2026-08-01").map(a=>a.balance);
    expect(await august()).toEqual([-10500,600,0]);
    expect((await ledger("2026-08",2)).carry).toBeUndefined();
    expect((await save(restore)).status).toBe(200);
    expect(await august()).toEqual([-10500,12400,0]);
    expect((await save({...rule,id:"carry:SAR:2026-03",currency:"SAR"})).status).toBe(200);
    expect(await august()).toEqual([0,12400,0]);
  });
  it("leaves an unconfigured account empty after payday, even with a new night shift", async () => {
    vi.spyOn(Date,"now").mockReturnValue(Date.parse("2026-12-27T12:00:00Z"));
    db.exec("UPDATE otp_sessions SET expires_at=4102444800000");
    const state = createDefaultDashboardState("light");
    const sync = async ():Promise<Ledger> => {
      db.prepare("INSERT OR REPLACE INTO dashboard_state VALUES(1,?,?)").run(JSON.stringify(state),"2026-12");
      return (await request(1,{action:"sync-payroll",offset:0},"2026-12")).json();
    };
    expect((await sync()).funds).toBeUndefined();
    state.shifts = generateShiftPattern("2026-11-01","2026-11-01",8);
    expect((await sync()).funds).toBeUndefined();
    expect(db.prepare("SELECT COUNT(*) n FROM expense_entries").get()?.n).toBe(0);
    state.salary = {currency:"SAR", totalSalary:5000, basicSalary:3000};
    expect((await sync()).funds).toMatchObject([{kind:"salary",amount:504500,night:4500}]);
  });
  it("posts previous-month pay once on the 25th, catches up, and respects edits and skips",async()=>{
    const stamp = vi.spyOn(Date,"now").mockReturnValue(Date.parse("2026-12-24T20:59:00Z"));
    db.exec("UPDATE otp_sessions SET expires_at=4102444800000");
    const payload = {version:1,theme:"light",salary:{basicSalary:8000,totalSalary:12000,currency:"SAR"},
      shifts:[["2026-11-12","ext",2],["2026-11-19","rdot",1],["2026-11-20","night",0],["2026-12-01","ext",6]]
        .map(([date,type,hours],i)=>({id:"s"+i,date,type,hours,nightEligible:type==="night",startTime:"01:00",endTime:"03:00"}))};
    db.prepare("INSERT INTO dashboard_state VALUES(1,?,?)").run(JSON.stringify(payload),"2026-12");
    const sync = async(id=1):Promise<Ledger> => (await request(id,{action:"sync-payroll",offset:-180},"2027-01")).json();
    expect((await sync()).funds).toBeUndefined();
    expect((await request(1,{action:"sync-payroll",offset:-900})).status).toBe(400);
    stamp.mockReturnValue(Date.parse("2026-12-24T21:00:00Z"));
    const [a,b] = await Promise.all([sync(),sync()]);
    expect(a.funds).toHaveLength(1);
    expect(a.funds).toEqual(b.funds);
    expect(a.funds![0]).toMatchObject({workMonth:"2026-11",date:"2026-12-25",base:1200000,
      night:4500,overtime:25000,amount:1229500,revision:1,automatic:true});
    expect((await sync(2)).funds).toBeUndefined();
    const save = (record:object) => request(1,{action:"save",entry:record});
    expect((await save({...a.funds![0],automatic:undefined,date:"2026-12-27",amount:1100000})).status).toBe(200);
    const adjusted = await sync();
    expect(statements(adjusted,"2026-12","2026-12-25")[0].balance).toBe(0);
    expect(statements(adjusted,"2026-12","2026-12-27")[0].balance).toBe(1100000);
    stamp.mockReturnValue(Date.parse("2027-02-25T12:00:00Z"));
    const later = await sync();
    expect(later.funds).toHaveLength(3);
    expect(statements(later,"2027-01","2027-02-25")[0]).toMatchObject({opening:1100000,paid:1250000,balance:2350000});
    expect((await save({kind:"salary-skip",id:"salary:2026-12",revision:1})).status).toBe(200);
    const after = await sync();
    expect(after.funds).toHaveLength(2);
    expect(after.skipped).toEqual([{kind:"salary-skip",id:"salary:2026-12",revision:2}]);
    expect(statements(after,"2027-02","2027-02-25")[0].opening).toBe(1100000);
  });
  it("guards inventory across concurrent sales, historical edits, and deleting a linked buy",async()=>{
    db.exec("UPDATE users SET username='wmanwar' WHERE id=1");
    const owner = (change?:object)=>request(1,change,"2026-03","wmanwar");
    const save = (entry:object)=>owner({action:"save",entry});
    const fill = {price:"100",units:"1",fee:"1",fx:"4"};
    const buy = {...entry,id:"buy",category:"Investment",investment:{asset:"ETH",fill},amount:40400,monthly:false};
    const sale = {id:"s1",kind:"sale",title:"ETH sale",revision:0,date:buy.date,method:"Bank",notes:"",reference:"",
      amount:47600,currency:"MYR",investment:{asset:"ETH",fill:{...fill,price:"200",units:"0.6"}}};
    expect((await request(2,{action:"save",entry:sale})).status).toBe(403);
    expect((await save(sale)).status).toBe(409);
    expect((await save(buy)).status).toBe(200);
    expect((await save({...sale,currency:"SAR"})).status).toBe(409);
    expect((await save({...sale,date:"2026-03-21"})).status).toBe(409);
    expect((await save({...sale,amount:80000})).status).toBe(400);
    const responses = await Promise.all([save(sale),save({...sale,id:"s2"})]);
    expect(responses.map(r=>r.status).sort()).toEqual([200,409]);
    const saved = (await responses.find(r=>r.ok)!.json()).entry;
    const removeBuy = {action:"remove",id:"buy",revision:1};
    expect((await owner(removeBuy)).status).toBe(409);
    expect((await save({...buy,revision:1,date:"2026-03-25"})).status).toBe(409);
    expect((await save({...buy,revision:1,currency:"PHP"})).status).toBe(409);
    expect((await save({...saved,amount:39600,investment:{asset:"ETH",fill:{...fill,price:"200",units:"0.5"}}})).status).toBe(200);
    const later = await (await request(1,undefined,"2028-01","wmanwar")).json();
    expect(later.entries).toHaveLength(2);
    expect(later.archived).toBeUndefined();
    expect((await owner({action:"remove",id:saved.id,revision:1})).status).toBe(409);
    expect((await owner({action:"remove",id:saved.id,revision:2})).status).toBe(200);
    expect((await owner(removeBuy)).status).toBe(200);
  });
  it("carries private money in forward as a credit, including after editing and deleting archived records",async()=>{
    const credit = {kind:"credit",source:"Money borrowed",date:"2026-03-20",id:"borrowed",currency:"PHP",
      amount:350050,method:"Bank",title:"Friend",reference:"",notes:"",revision:0};
    const save = (fields:object)=>request(2,{action:"save",entry:{...credit,...fields}});
    for (const fields of [{source:"Salary"},{amount:-3},{currency:"GBP"},{monthly:true}]) {
      expect((await save(fields)).status).toBe(400);
    }
    expect((await save({})).status).toBe(200);
    expect(await (await request(2)).json()).toMatchObject({entries:[{...credit,revision:1}]});
    const later = async(id:number)=>(await request(id,undefined,"2026-06")).json();
    expect(await later(1)).toEqual({entries:[],visible:true});
    expect(await later(2)).toMatchObject({entries:[],archived:{SAR:0,MYR:0,PHP:350050}});
    expect((await save({amount:500,currency:"MYR",revision:1})).status).toBe(200);
    expect(await later(2)).toMatchObject({archived:{SAR:0,MYR:500,PHP:0}});
    expect((await request(2,{action:"remove",id:credit.id,revision:2})).status).toBe(200);
    expect(await later(2)).toEqual({entries:[],visible:true});
  });
  it("allows owner-only buys, revision checks and private plans without double-counting archived costs",async()=>{
    db.exec("UPDATE users SET username='wmanwar' WHERE id=1");
    const buy = {...entry,id:"coin",category:"Investment",monthly:false,investment:{asset:"BTC"}};
    const prefs = {id:"invest:settings",kind:"investment-settings",revision:0,plan:null,quotes:[],myrRate:4};
    const owner = (change?:object)=>request(1,change,"2027-05","wmanwar");
    for (const record of [buy,prefs]) {
      const save = {action:"save",entry:record};
      expect((await request(2,save)).status).toBe(403);
      expect((await request(2,save,"2027-05","wmanwar")).status).toBe(409);
      expect((await owner(save)).status).toBe(200);
      expect((await owner(save)).status).toBe(409);
    }
    expect(await (await owner()).json()).toEqual({investmentsEnabled:true,entries:[{...buy,revision:1}],
      settings:{...prefs,revision:1},visible:true});
    expect(await (await request(2)).json()).toEqual({entries:[],visible:true});
    expect((await owner({action:"save",entry:{...buy,revision:1,monthly:true}})).status).toBe(400);
  });

  it("persists per-user accounts and dated corrections without mixing them with expenses",async()=>{
    const view = {id:"view:currencies",kind:"currency-settings",revision:0,currencies:["SAR","PHP"]};
    const delta = {id:"adjustment:a",kind:"adjustment",revision:0,currency:"PHP",amount:-520,date:"2027-02-05"};
    const save=(data:object)=>request(2,{action:"save",entry:data});
    expect((await save({...view,includeInvestments:true})).status).toBe(403);
    db.exec("UPDATE users SET username='wmanwar' WHERE id=1");
    const owner = (flag:unknown)=>request(1,{action:"save",entry:{...view,includeInvestments:flag}},"2026-03","wmanwar");
    expect((await owner("yes")).status).toBe(400);
    expect((await owner(true)).status).toBe(200);
    for(const currencies of [[],["GBP"],["SAR","SAR"]]) expect((await save({...view,currencies})).status).toBe(400);
    expect((await save(view)).status).toBe(200);
    expect((await save(delta)).status).toBe(200);
    expect(await (await request(2,undefined,"2028-01")).json()).toMatchObject({
      view:{...view,revision:1},funds:[{...delta,revision:1}],order:[delta.id]
    });
    expect(await (await request(1,undefined,"2027-01","wmanwar")).json()).toMatchObject({
      view:{...view,revision:1,includeInvestments:true},entries:[],visible:true
    });
  });
  it("requires the right session and validates input", async () => {
    expect((await request(0)).status).toBe(401);
    expect((await request(0, {action:"save", entry})).status).toBe(401);
    expect((await request(1, {action:"save", entry}, "2026-03", "two")).status).toBe(409);
    expect((await request(1, undefined, "2026-19")).status).toBe(400);
    expect((await request(1, {action:"save", entry:{...entry, amount:-1}})).status).toBe(400);
  });

  it("isolates edits, deletes and calendar privacy even for equal display names", async () => {
    const create = {action:"save", entry};
    const saved = {...entry, revision:1};
    expect(await (await request(1, create)).json()).toEqual({entry:saved});
    expect((await request(1, create)).status).toBe(409);
    expect((await request(1,{action:"visibility",visible:false})).status).toBe(200);
    expect(await (await request(2)).json()).toEqual({entries:[],visible:true});
    const update = {action:"save",entry:{...saved, amount:500}};
    const remove = {action:"remove",id:entry.id,revision:1};
    expect((await request(2, update)).status).toBe(409);
    expect((await request(2, remove)).status).toBe(409);
    expect(await (await request(1,undefined,"2028-09")).json()).toEqual({entries:[saved],visible:false});
    expect((await request(1, update)).status).toBe(200);
    expect((await request(1, update)).status).toBe(409);
    expect((await request(1, remove)).status).toBe(409);
    expect((await request(1, {...remove, revision:2})).status).toBe(200);
    expect(await (await request(1)).json()).toEqual({entries:[],visible:false});
  });

  it("loads adjacent dates only and skips old one-off entries", async () => {
    await request(1, {action:"save",entry:{...entry, monthly:false}});
    for (const month of ["2026-02","2026-03","2026-04","2026-05"]) {
      const result = await (await request(1,undefined,month)).json();
      expect(result.entries).toHaveLength(month === "2026-05" ? 0 : 1);
    }
  });
  it("loads isolated pay history and opening balances and aggregates expired transactions once", async () => {
    const salary = {kind:"salary", workMonth:"2026-11", id:"salary:2026-11", date:"2026-12-26",
      amount:550000, base:500000, night:5000, overtime:45000, currency:"SAR", revision:0};
    const opening = {kind:"opening", id:"opening:SAR", amount:35000, currency:"SAR", revision:0};
    const save = (e:object) => request(1, {action:"save", entry:e});
    expect((await save({...salary,date:"2026-11-28"})).status).toBe(400);
    expect((await save({...salary,id:"salary:another"})).status).toBe(400);
    expect((await save(salary)).status).toBe(200);
    expect((await save(salary)).status).toBe(409);
    expect((await save(opening)).status).toBe(200);
    expect((await save({...entry,date:"2025-12-26",until:"2026-02",amount:1000})).status).toBe(200);
    expect((await save({...entry,id:"t",kind:"transfer",currency:"SAR",destination:"PHP",received:15000,
      amount:1000,fee:25})).status).toBe(200);
    expect(await (await request(1,undefined,"2027-01")).json()).toMatchObject({
      archived:{SAR:-1025,PHP:15000,MYR:-3000}, entries:[],
      funds:[{...opening, revision:1},{...salary,revision:1}]
    });
    expect(await (await request(2,undefined,"2027-01")).json()).toEqual({entries:[],visible:true});
    const remove = {action:"remove",id:salary.id,revision:1};
    expect((await request(2,remove)).status).toBe(409);
    expect((await request(1,remove)).status).toBe(200);
    expect(await (await request(1,undefined,"2027-01")).json()).toMatchObject({
      funds:[{...opening,revision:1}],archived:{SAR:-1025,PHP:15000,MYR:-3000}
    });
  });
});
