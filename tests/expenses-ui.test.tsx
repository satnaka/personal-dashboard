import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DutyDashboard } from "../src/components/DutyDashboard";
import { DEFAULT_SALARY_SETTINGS } from "../src/lib/duty";
import type { Ledger } from "../src/lib/expenses";

let book: Ledger;
beforeEach(() => {
  book = {entries:[],visible:true};
  vi.stubGlobal("matchMedia", () => ({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()}));
  // jsdom does not implement native dialog actions.
  HTMLDialogElement.prototype.showModal = function() { this.setAttribute("open",""); };
  HTMLDialogElement.prototype.close = function() { this.removeAttribute("open"); };
  vi.stubGlobal("fetch",vi.fn(async (_url: string, init: RequestInit) => {
    if (!init.body) return Response.json(book);
    const change = JSON.parse(String(init.body));
    if (change.action === "visibility") book.visible = change.visible;
    else if (change.action === "save") {
      change.entry.revision++;
      book.entries = [change.entry,...book.entries.filter(e => e.id !== change.entry.id)];
    } else book.entries = book.entries.filter(e => e.id !== change.id);
    return Response.json(change);
  }));
  render(<DutyDashboard user={{username:"demo",displayName:"Test"}} theme="light"
    onThemeChange={vi.fn()} onLogout={vi.fn()} shifts={[]} setShifts={vi.fn()}
    salary={DEFAULT_SALARY_SETTINGS} setSalary={vi.fn()} />);
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.unstubAllGlobals();
});
const click = (name:string) => fireEvent.click(screen.getByRole("button",{name}));
const fill = (label:string, value:string) => fireEvent.change(screen.getByLabelText(label),{target:{value}});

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

it("updates salary exactly once for a transfer and restores it on deletion", async () => {
  click("Expenses");
  await screen.findByRole("button",{name:"SAR expenses"});
  click("Record transfer");
  fill("Sent (SAR)","1000");
  fill("Fee (SAR)","5");
  fill("Amount received","1177");
  fill("Recipient","Family");
  click("Save transfer");
  await screen.findByText("Family");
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
