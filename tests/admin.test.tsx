import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DutyDashboard } from "../src/components/DutyDashboard";
import { AdminPanel } from "../src/components/AdminPanel";
import { createDefaultDashboardState } from "../src/lib/dashboardState";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function() { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function() { this.removeAttribute("open"); };
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.unstubAllGlobals();
});

function dashboard(canManageUsers: boolean) {
  const state = createDefaultDashboardState("dark");
  return <DutyDashboard user={{username:"owner",displayName:"Owner",canManageUsers}} theme="dark"
    onThemeChange={vi.fn()} onLogout={vi.fn()} calendar={{shifts:[]}} setCalendar={vi.fn()}
    salary={state.salary} setSalary={vi.fn()} />;
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (field: string, value: string) =>
  fireEvent.change(screen.getByLabelText(field), {target: { value }});

it("shows the panel to the owner in the phone menu and adds using only name and email", async () => {
  const users = [{name:"Owner",maskedEmail:"o•••r@example.org",owner:true}];
  const api = vi.fn(async (path: string, init: RequestInit) => {
    if (path.startsWith("/api/expenses")) return new Promise<Response>(() => {});
    if (init.method === "POST") {
      users.unshift({name:"Sam",maskedEmail:"s•••@example.org",owner:false});
      return Response.json({created:true}, {status:201});
    }
    return Response.json({users,hasMore:false});
  });
  vi.stubGlobal("fetch", api);
  const {rerender} = render(dashboard(false));
  expect(screen.queryByText("Admin panel")).toBeNull();
  click("Open menu");
  expect(screen.queryByText("Admin panel")).toBeNull();
  rerender(dashboard(true));
  click("Admin panel");
  const panel = screen.getByRole("dialog", { name:"Admin panel" });
  expect(await within(panel).findByText("o•••r@example.org")).toBeVisible();
  expect(within(panel).getAllByRole("textbox")).toHaveLength(2);
  type("Name"," Sam ");
  type("Email","SAM@example.org");
  click("Add user");
  expect(await screen.findByText("s•••@example.org")).toBeVisible();
  expect(screen.getByText(/Sam can now sign in/)).toBeVisible();
  expect(screen.getByLabelText("Name")).toHaveValue("");
  expect(api).toHaveBeenCalledWith("/api/admin/users", expect.objectContaining({
    method:"POST", credentials:"same-origin", body:JSON.stringify({name:"Sam", email:"sam@example.org"})
  }));
  click("Close");
  expect(screen.queryByRole("dialog")).toBeNull();
}, 20000);

it("keeps the draft on error and prevents duplicate submits", async () => {
  let finish!: (response: Response) => void;
  const api = vi.fn(async (_: string, init: RequestInit) => init.method === "POST"
    ? new Promise<Response>(resolve => { finish = resolve; })
    : Response.json({users:[],hasMore:false}));
  vi.stubGlobal("fetch",api);
  render(<AdminPanel onClose={vi.fn()}/>);
  await screen.findByText("No users on this page.");
  type("Name","Sam");
  type("Email","bad@email");
  click("Add user");
  expect(screen.getByRole("alert")).toHaveTextContent("valid email");
  type("Email","sam@example.org");
  click("Add user");
  expect(screen.getByText("Adding user…")).toBeDisabled();
  finish(Response.json({error:"This email already has access.",field:"email"},{status:409}));
  expect(await screen.findByRole("alert")).toHaveTextContent("already has access");
  expect(screen.getByLabelText("Email")).toHaveValue("sam@example.org");
  expect(api).toHaveBeenCalledTimes(2);
});
