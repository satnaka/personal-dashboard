// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { onRequestGet, onRequestPost, onRequestDelete } from "../functions/api/auth";
import type { DashboardEnv, PreparedStatement } from "../functions/_shared";
import { createStoredSession } from "../functions/_shared";
import { onRequest as manageUsers } from "../functions/api/admin/users";
import { onRequestGet as loadState, onRequestPut as storeState } from "../functions/api/state";
import { createDefaultDashboardState, normalizeDashboardState } from "../src/lib/dashboardState";
import { planHistory, planPaste, recordPattern } from "../src/lib/patternUndo";

// Exercise the actual D1 SQL, including RETURNING and conditional writes, in memory.
let db: DatabaseSync;
let env: DashboardEnv;
const mail = "member@example.com";
const messages: { userId: string; email: string }[] = [];
let providerUser: { $id: string; email: string; status: boolean; emailVerification: boolean };
const otp = () => "01234" + messages.length;

it("saves undo with its roster, rejects stale or other-account tabs and restores after reloading", async () => {
  const token = await createStoredSession(env,1);
  function request(revision: string, state?: object, user = "member") {
    const request = new Request("https://example.com/api/state", {
      headers: { Cookie:"personal_dashboard_session=" + token, "X-Dashboard-User":user,
        "X-Dashboard-Revision":revision, "Content-Type":"application/json" },
      method: state ? "PUT" : "GET", body: state ? JSON.stringify(state) : undefined
    });
    return (state ? storeState : loadState)({env, request, waitUntil() {}});
  }
  const original = createDefaultDashboardState("light");
  const update = { ...original, ...planPaste(original.shifts, "2027-01-01","2027-01-03") };
  expect((await request("new",update)).status).toBe(200);
  expect((await request("new",original)).status).toBe(409);
  const response = await request("");
  const rev = response.headers.get("X-Dashboard-Revision")!;
  const loaded = normalizeDashboardState(await response.json(),"dark")!;
  expect(loaded.patternUndo?.applied).toHaveLength(3);
  expect((await request(rev,original,"other")).status).toBe(409);
  const twice = recordPattern(loaded,planPaste(loaded.shifts,"2027-01-02","2027-01-05"));
  expect((await request(rev,{...original,...twice})).status).toBe(200);
  expect((await request(rev,update)).status).toBe(409);
  for (const [direction,expected] of [["undo",update],["undo",original],["redo",update],["redo",twice]] as const) {
    const saved = await request("");
    const state = normalizeDashboardState(await saved.json(),"dark")!;
    const {state: next} = planHistory(state,direction)!;
    expect(next.shifts).toEqual(expected.shifts);
    expect((await request(saved.headers.get("X-Dashboard-Revision")!,{...original,...next})).status).toBe(200);
  }
  expect(await (await request("")).json()).toEqual({...original,...twice});
});

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  for (const migration of ["0001_dashboard_state", "0002_email_codes"]) {
    db.exec(readFileSync("migrations/" + migration + ".sql", "utf8"));
  }
  db.exec("INSERT INTO users VALUES (1, 'member', 'RD', '', '', '2026'), (2, 'other', 'RD', '', '', '2026')");
  db.exec(readFileSync("migrations/0005_user_access.sql", "utf8"));
  env = {
    DB: {
      prepare(query) {
        const statement = db.prepare(query);
        let args: Record<string, string | number | null> = {};
        return {
          bind(...values) {
            args = Object.fromEntries(values.map((v, i) => ["?" + (i + 1), v]));
            return this;
          },
          async first<T>() { return (statement.get(args) ?? null) as T | null; },
          async all<T>() { return { results: statement.all(args) as T[] }; },
          async run() { return statement.run(args); }
        } as PreparedStatement;
      }
    },
    OTP_ACCOUNTS: JSON.stringify({[mail]: "member", "second@example.com": "other"})
  };
  messages.length = 0;
  providerUser = { $id: "a-user", email: mail, emailVerification: true, status: true };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    const project = headers.get("X-Appwrite-Project");
    const path = new URL(url).pathname;
    if (!project || headers.has("X-Appwrite-Key")) throw new Error("Unexpected authentication");
    const body = init.body && JSON.parse(String(init.body));
    if (init.method === "POST" && path === "/v1/account/tokens/email") {
      messages.push(body);
      return Response.json({ $id: "request-" + messages.length }, {status: 201});
    }
    const temp = "a_session_" + project + "=provider-cookie";
    if (init.method === "POST" && path === "/v1/account/sessions/token") {
      if (body.tokenId !== "request-" + messages.length || body.secret !== otp()) {
        return Response.json({}, {status: 401});
      }
      return Response.json({ userId: "a-user" }, {status: 201, headers: [
        ["Set-Cookie", "unrelated=ignore; Secure"],
        ["Set-Cookie", temp + "; HttpOnly; Secure"]
      ]});
    }
    if (headers.get("cookie") !== temp) throw new Error("Incorrect cookie");
    if (init.method === "GET" && path === "/v1/account") return Response.json(providerUser);
    if (init.method === "DELETE" && path === "/v1/account/sessions/current") {
      return new Response(null, {status: 204});
    }
    throw new Error("Unexpected request");
  }));
});

afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function post(body: object) {
  const pending: Promise<unknown>[] = [];
  const response = await onRequestPost({
    env, waitUntil(p) { pending.push(p); },
    request: new Request("https://example.com/api/auth", {
      method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)
    })
  });
  await Promise.all(pending);
  return response;
}

const send = (email = mail) => post({mode:"send", email});
const verify = (code: string, email = mail) => post({mode:"verify", email, code});

describe("owner-managed access", () => {
  const input = { name: " نور علي ", email: "  Noor.Ali+test@Example.ORG " };
  const email = "noor.ali+test@example.org";
  let owner: string;

  function admin(cookie: string, data?: unknown, origin = "https://example.com", params = "") {
    return manageUsers({ env, waitUntil() {},
      request: new Request("https://example.com/api/admin/users" + params, {
        method: data === undefined ? "GET" : "POST",
        headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json", "X-Dashboard-User": "wmanwar" },
        body: JSON.stringify(data)
      })
    });
  }

  beforeEach(async () => {
    db.exec(readFileSync("migrations/0003_retire_password_access.sql", "utf8"));
    db.exec("INSERT INTO users (id,username,display_name,retired_password_salt,retired_password_hash,created_at) " +
      "VALUES (3,'wmanwar','Owner','!','!','2026'), (4,'retired','Inactive','!','!','2026')");
    env.OTP_ACCOUNTS = JSON.stringify({...JSON.parse(env.OTP_ACCOUNTS!), "owner@example.org": "wmanwar"});
    owner = "personal_dashboard_session=" + await createStoredSession(env, 3);
  });

  it("requires a live owner session to read or create and rejects cross-site writes", async () => {
    const member = "personal_dashboard_session=" + await createStoredSession(env, 1);
    for (const data of [undefined, input]) {
      expect((await admin("", data)).status).toBe(401);
      expect((await admin(member, data)).status).toBe(403);
    }
    expect((await admin(owner, input, "https://other.example.com")).status).toBe(403);
    expect((await admin(owner, input, "")).status).toBe(403);
    db.exec("UPDATE otp_sessions SET expires_at = 0");
    expect((await admin(owner, input)).status).toBe(401);
    expect(db.prepare("SELECT count(*) n FROM users").get()?.n).toBe(4);
  });

  it("adds a new isolated user who can sign in by OTP immediately with no secret update", async () => {
    const original = env.OTP_ACCOUNTS;
    const response = await admin(owner, input);
    expect(response.status).toBe(201);
    expect(messages).toHaveLength(0);
    expect(env.OTP_ACCOUNTS).toBe(original);
    const newAccount = db.prepare("SELECT id, username, display_name FROM users WHERE login_email = ?").get(email)!;
    expect(newAccount.username).toMatch(/^user_[a-f0-9]+$/);
    expect(newAccount.display_name).toBe("نور علي");
    expect((await send(input.email)).status).toBe(202);
    expect(messages).toEqual([{email, userId: "unique()"}]);
    providerUser.email = email;
    const login = await verify(otp(), input.email);
    expect(login.status).toBe(200);
    expect((await login.json()).user).toEqual({username:newAccount.username, displayName:"نور علي"});
    const cookie = login.headers.get("Set-Cookie")!;
    expect((await admin(cookie, input)).status).toBe(403);
    db.exec("INSERT INTO dashboard_state VALUES (3,'owner-state','2026')");
    const state = await loadState({env, waitUntil(){}, request: new Request("https://example.com/api/state",
      {headers:{ Cookie:cookie }})});
    expect(state.status).toBe(204);
    const users = await admin(owner);
    expect(users.headers.get("Cache-Control")).toBe("no-store");
    const page = await users.json();
    expect(page.users).toHaveLength(4);
    expect(page.users[0]).toEqual({name:"نور علي",maskedEmail:"n•••t@example.org",owner:false});
    expect(JSON.stringify(page)).not.toMatch(/Inactive|login_email|retired_password|member@|owner@|noor.ali|wmanwar/);
  });

  it("protects legacy and newly added emails, including concurrent duplicates", async () => {
    expect((await admin(owner, {...input,email:"  OWNER@EXAMPLE.ORG "})).status).toBe(409);
    expect((await admin(owner, {...input,email:" MEMBER@example.com "})).status).toBe(409);
    const pair = await Promise.all([admin(owner, input), admin(owner, {...input,email})]);
    expect(pair.map(r => r.status).sort()).toEqual([201,409]);
    expect((await admin(owner, {...input,email:"separate@example.org"})).status).toBe(201);
    expect(db.prepare("SELECT COUNT(*) n FROM users").get()?.n).toBe(6);
    expect(() => db.exec("UPDATE users SET login_email='new@example.org' WHERE id=3")).toThrow();
    expect((await send()).status).toBe(202);
    expect((await verify(otp())).status).toBe(200);
    const session = await onRequestGet({env, waitUntil(){}, request:new Request("https://example.com/api/auth",
      {headers:{Cookie:owner}})});
    expect((await session.json()).user.canManageUsers).toBe(true);
  });

  it("rejects invalid or privileged fields, limits creation and fails closed on invalid config", async () => {
    for (const invalid of [{name:" "},{name:"A".repeat(81)},{name:123},{email:"a..b@foo.com"},
      {email:"u@foo"},{email:"a@b..com"},{email:["x@example.com"]}]) {
      expect((await admin(owner,{...input,...invalid})).status).toBe(422);
    }
    for (const extra of [{username:"wmanwar"},{role:"owner"},{id:3},{canManageUsers:true}]) {
      expect((await admin(owner,{...input,...extra})).status).toBe(400);
    }
    for (let i=0;i<10;i++) expect((await admin(owner,{...input,email:mail})).status).toBe(409);
    expect((await admin(owner,input)).status).toBe(429);
    env.OTP_ACCOUNTS = "{}";
    expect((await admin(owner,input)).status).toBe(503);
    expect(db.prepare("SELECT count(*) n FROM users").get()?.n).toBe(4);
  });
});

describe("registered email sign-in", () => {
  it("uses Workers-compatible manual redirects for every Appwrite request", async () => {
    await send();
    expect((await verify(otp())).status).toBe(200);
    const calls = vi.mocked(fetch).mock.calls;
    expect(calls).toHaveLength(4); // send, verify, read account, close temporary session
    for (const [, init] of calls) expect(init?.redirect).toBe("manual");
  });

  it("does not accept a redirect as an issued code", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ $id: "not-a-token" }, {
      status: 307, headers: { Location: "https://redirect.invalid/" }
    }));
    expect((await send()).status).toBe(202);
    expect(db.prepare("SELECT token_id FROM email_codes").get()).toMatchObject({token_id:null});
    expect((await verify("123456")).status).toBe(401);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("uses the mapped username even for identical display names, issuing a single session", async () => {
    const response = await send("  Member@EXAMPLE.com ");
    expect(response.status).toBe(202);
    expect(messages[0]).toEqual({email: mail, userId: "unique()"});
    expect(db.prepare("SELECT token_id FROM email_codes").get()).toMatchObject({token_id:"request-1"});
    const code = otp();
    expect(await response.text()).not.toContain(code);
    expect((await verify(code, "second@example.com")).status).toBe(401);
    const both = await Promise.all([verify(code), verify(code)]);
    expect(both.map(r => r.status).sort()).toEqual([200,401]);
    const cookie = both.find(r => r.ok)!.headers.get("Set-Cookie")!;
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    expect(cookie).not.toContain("provider-cookie");
    expect((await verify(code)).status).toBe(401);
    const session = await onRequestGet({env, waitUntil() {},
      request: new Request("https://example.com/api/auth", {headers:{Cookie: cookie}})});
    expect(await session.json()).toMatchObject({user: {username:"member"}});
    const context = {env, waitUntil() {}, request: new Request("https://example.com/api/auth", {headers:{Cookie: cookie}})};
    await onRequestDelete(context);
    expect(await (await onRequestGet(context)).json()).toMatchObject({authenticated:false});
  });

  it("retiring password access leaves OTP sessions and the original calendar intact", async () => {
    db.exec("INSERT INTO dashboard_state VALUES (1,'existing-calendar','2026')");
    db.exec("INSERT INTO sessions VALUES ('old-session',1,1999999999999,0)");
    await send();
    const cookie = (await verify(otp())).headers.get("Set-Cookie")!;
    db.exec(readFileSync("migrations/0003_retire_password_access.sql", "utf8"));
    expect(() => db.prepare("SELECT password_hash FROM users")).toThrow();
    expect(() => db.prepare("SELECT * FROM sessions")).toThrow();
    expect(db.prepare("SELECT payload FROM dashboard_state WHERE user_id=1").get())
      .toMatchObject({payload:"existing-calendar"});
    const session = await onRequestGet({env, waitUntil() {},
      request:new Request("https://example.com/api/auth", {headers:{Cookie:cookie}})});
    expect(await session.json()).toMatchObject({user:{username:"member"}});
  });

  it("prevents registration, password logins and unregistered delivery", async () => {
    expect((await post({mode: "login", username: "member", password: "irrelevant"})).status).toBe(400);
    expect((await post({mode: "register", email: mail})).status).toBe(400);
    const unknown = await send("unknown@example.com");
    expect(messages).toHaveLength(0);
    const known = await send();
    expect(await unknown.text()).toBe(await known.text());
    expect(unknown.status).toBe(known.status);
  });

  it("throttles resends, replaces the old code and checks expiry", async () => {
    const time = vi.spyOn(Date, "now").mockReturnValue(1_900_000_000_000);
    await send();
    const code = otp();
    await send();
    expect(messages).toHaveLength(1);
    time.mockReturnValue(1_900_000_060_001);
    await send();
    expect(messages).toHaveLength(2);
    if (code !== otp()) expect((await verify(code)).status).toBe(401);
    time.mockReturnValue(1_900_000_660_002);
    expect((await verify(otp())).status).toBe(401);
  });

  it("rejects a correct code after five mistakes and rate limits sends", async () => {
    await send();
    const bad = otp() === "111111" ? "222222" : "111111";
    for (let n=0; n<5; n++) expect((await verify(bad)).status).toBe(401);
    expect((await verify(otp())).status).toBe(401);
    for (let n=0; n<9; n++) await send();
    expect((await send()).status).toBe(429);
  });

  it("fails closed when the provider is missing or refuses delivery", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({success:false},{status:403}));
    await send();
    expect((await verify("123456")).status).toBe(401);
    expect(db.prepare("SELECT token_id FROM email_codes").get()).toMatchObject({token_id:null});
    delete env.OTP_ACCOUNTS;
    expect((await send()).status).toBe(503);
  });

  it.each([
    { email: "other@example.com" },
    { emailVerification: false },
    { status: false },
    { $id: "wrong-user" }
  ])("rejects mismatched or unverified provider identity %j", async mismatch => {
    await send();
    Object.assign(providerUser, mismatch);
    const result = await verify(otp());
    expect(result.status).toBe(401);
    expect(result.headers.has("Set-Cookie")).toBe(false);
    expect(db.prepare("SELECT * FROM otp_sessions").get()).toBeUndefined();
    expect(fetch).toHaveBeenLastCalledWith(expect.stringMatching(/sessions\/current$/),
      expect.objectContaining({method: "DELETE"}));
  });

  it("never trusts a caller-supplied token ID and fails closed without a provider session", async () => {
    await send();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({userId:"a-user"}, {status:201}));
    const result = await post({mode:"verify", email:mail, code:otp(), tokenId:"injected"});
    expect(result.status).toBe(503);
    expect(fetch).toHaveBeenLastCalledWith(expect.stringMatching(/sessions\/token$/),
      expect.objectContaining({body: JSON.stringify({tokenId:"request-1", secret:otp()})}));
    expect(db.prepare("SELECT * FROM otp_sessions").get()).toBeUndefined();
  });
});
