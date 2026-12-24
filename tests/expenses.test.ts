// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

afterEach(() => db.close());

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
    for(const currencies of [[],["GBP"],["SAR","SAR"]]) expect((await save({...view,currencies})).status).toBe(400);
    expect((await save(view)).status).toBe(200);
    expect((await save(delta)).status).toBe(200);
    expect(await (await request(2,undefined,"2028-01")).json()).toMatchObject({
      view:{...view,revision:1},funds:[{...delta,revision:1}],order:[delta.id]
    });
    expect(await (await request(1)).json()).toEqual({entries:[],visible:true});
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
  });
});
