import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DutyDashboard } from "../src/components/DutyDashboard";
import { ShiftPatternModal } from "../src/components/ShiftPatternModal";
import { createDefaultDashboardState } from "../src/lib/dashboardState";
import type { CalendarState } from "../src/lib/patternUndo";
import { generateShiftPattern, type DutyShift } from "../src/lib/duty";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function() { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function() { this.removeAttribute("open"); };
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.getByRole("button", { name });
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function openModal(shifts: DutyShift[]) {
  const callbacks = { onContinue: vi.fn(), onClose: vi.fn(), onPaste: vi.fn() };
  render(<ShiftPatternModal shifts={shifts} selected={new Date(2027, 0, 1)} {...callbacks} />);
  return callbacks;
}

function renderCalendar() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 27, 12));
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  const demo = createDefaultDashboardState("light");
  demo.shifts = generateShiftPattern("2026-08-02", "2026-12-31");
  demo.shifts.push({ ...demo.shifts[0], date: "2027-01-04", type: "al", id: "leave" });
  function Calendar() {
    const [calendar, setCalendar] = useState<CalendarState>({shifts: demo.shifts});
    return <DutyDashboard user={{username:"demo", displayName:"Test"}} theme="light"
      onThemeChange={vi.fn()} onLogout={vi.fn()} calendar={calendar} setCalendar={setCalendar}
      salary={demo.salary} setSalary={vi.fn()} />;
  }
  render(<Calendar />);
}

it("prefills OT and shows only the saved duration on each coloured calendar block", () => {
  renderCalendar();
  for (const [code, hours, end] of [["EXT", 3.5, "21:30"], ["RDOT", 8.5, "15:30"]] as const) {
    fireEvent.click(screen.getByLabelText("Add duty on Friday, January 1, 2027"));
    fireEvent.click(screen.getByRole("radio", {name: new RegExp("^" + code)}));
    expect(screen.getByLabelText(/Overtime hours/)).toHaveValue(hours);
    expect(screen.getByLabelText("End time")).toHaveValue(end);
    fireEvent.click(screen.getByText("Add to calendar"));
  }
  for (const view of ["Month", "Week", "Day"]) {
    fireEvent.click(screen.getByText(view));
    const ext = screen.getByLabelText(/EXT · Extension/);
    const rdot = screen.getByLabelText(/RDOT · Rest day OT/);
    expect(ext).toHaveTextContent(/^3\.5h$/);
    expect(rdot).toHaveTextContent(/^8\.5h$/);
    expect(ext).toHaveAttribute("data-type", "ext");
    expect(rdot).toHaveAttribute("data-type", "rdot");
  }
  fireEvent.click(screen.getByLabelText(/EXT · Extension/));
  fireEvent.change(screen.getByLabelText(/Overtime hours/), {target:{value:"4"}});
  fireEvent.click(screen.getByText("Save changes"));
  fireEvent.click(screen.getByText("Month"));
  expect(screen.getByLabelText(/EXT · Extension/)).toHaveTextContent(/^4h$/);
  fireEvent.click(screen.getByLabelText(/EXT · Extension/));
  expect(screen.getByLabelText(/Overtime hours/)).toHaveValue(4);
}, 30000);

it("previews the next month, keeps leave and resumes again from the updated calendar", () => {
  renderCalendar();
  fireEvent.click(button("Shift pattern"));
  expect(button("Continue Pattern")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByLabelText("Start from")).toHaveValue("2027-01-01");
  expect(screen.getByDisplayValue("Auto · Night shift · day 1 of 6")).toBeInTheDocument();
  expect(screen.getByLabelText("Jan 4, 2027: AL (kept)")).toBeInTheDocument();
  change("Fill calendar through", "2027-01-05");
  expect(screen.getByText("4 days to add")).toBeInTheDocument();
  fireEvent.click(button("Add to calendar"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("button", {name:/2027-01-04 AL/})).toBeInTheDocument();
  expect(screen.queryByRole("button", {name:/2027-01-04 N/})).toBeNull();
  expect(screen.getByRole("button", {name:/2027-01-05 N/})).toBeInTheDocument();
  fireEvent.click(button("Shift pattern"));
  expect(screen.getByLabelText("Start from")).toHaveValue("2027-01-06");
  expect(screen.getByDisplayValue("Auto · Night shift · day 6 of 6")).toBeInTheDocument();
  expect(screen.getByLabelText("Jan 7, 2027: OFF (new)")).toBeInTheDocument();
}, 30000);

it("uses the tap alternative across months and retains Undo after dismissing its notice", () => {
  renderCalendar();
  fireEvent.click(screen.getByLabelText("Shift pattern"));
  fireEvent.click(button("Copy dates"));
  fireEvent.click(screen.getByLabelText(/2026-12-24 E/));
  fireEvent.click(screen.getByLabelText(/2026-12-31 OFF/));
  expect(screen.getByText(/8 days copied/)).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Add duty on Friday, January 1, 2027"));
  expect(screen.getByText(/7 pasted/)).toBeInTheDocument();
  expect(screen.getByLabelText(/2027-01-08 OFF/)).toBeInTheDocument();
  fireEvent.click(screen.getByText("Undo"));
  expect(screen.getByText("Jan 1, 2027 – Jan 3, 2027")).toBeInTheDocument();
  fireEvent.click(button("Cancel"));
  fireEvent.click(screen.getByText("Done"));
  fireEvent.click(screen.getByLabelText("Dismiss pattern notice"));
  fireEvent.click(screen.getByLabelText("Shift pattern"));
  fireEvent.click(button("Undo last pattern"));
  fireEvent.click(button("Undo pattern"));
  expect(screen.queryByLabelText(/2027-01-08 OFF/)).toBeNull();
  expect(screen.getByLabelText(/2027-01-04 AL/)).toBeInTheDocument();
  expect(screen.getByText("Pattern undone")).toBeInTheDocument();
}, 30000);

it("drags once, previews three 24-day cycles and undoes them newest first without leaving multi-paste", () => {
  renderCalendar();
  const cell = (pattern: RegExp) => screen.getByLabelText(pattern).closest(".day-cell")!;
  const first = cell(/2026-12-08 N/);
  const last = cell(/2026-12-31 OFF/);
  fireEvent.pointerDown(first, {button:0, pointerType:"mouse"});
  fireEvent.pointerEnter(last, {pointerType:"mouse"});
  fireEvent.pointerUp(last);
  expect(screen.getByText(/24 days copied/)).toBeInTheDocument();
  const jan = cell(/Add duty on Friday, January 1, 2027/);
  fireEvent.pointerEnter(jan);
  expect(jan.querySelector(".preview-shift")).toBeNull();
  fireEvent.pointerMove(jan);
  expect(jan.querySelector(".preview-shift")).toHaveTextContent("N");
  expect(screen.queryByLabelText(/2027-01-01 N/)).toBeNull();
  fireEvent.click(jan);
  expect(screen.getByText(/23 pasted/)).toBeInTheDocument();
  expect(cell(/2027-01-04 AL/)).toBeInTheDocument();
  fireEvent.click(cell(/2027-01-01 N/));
  expect(screen.getByText(/No empty matching dates/)).toBeInTheDocument();
  const second = cell(/Add duty on Monday, January 25, 2027/);
  expect(second).toHaveAttribute("data-next");
  fireEvent.click(second);
  fireEvent.click(screen.getByText("Next: Feb 18, 2027"));
  expect(screen.getByLabelText(/2027-02-17 OFF/)).toBeInTheDocument();
  expect(screen.queryByLabelText(/2027-02-18 N/)).toBeNull();
  fireEvent.click(cell(/Add duty on Thursday, February 18, 2027/));
  expect(screen.getByText("Next: Mar 14, 2027")).toBeInTheDocument();
  for (const start of [/2027-02-18 N/, /2027-01-25 N/, /2027-01-01 N/]) {
    fireEvent.click(screen.getByText("Undo"));
    fireEvent.click(screen.getByText("Undo pattern"));
    expect(screen.queryByLabelText(start)).toBeNull();
    expect(screen.getByText("Done")).toBeInTheDocument();
  }
  expect(screen.queryByText("Undo")).toBeNull();
  expect(cell(/2027-01-04 AL/)).toBeInTheDocument();
  for (const next of ["Jan 25", "Feb 18", "Mar 14"]) {
    fireEvent.click(screen.getByText("Redo"));
    fireEvent.click(screen.getByText("Redo pattern"));
    expect(screen.getByText("Next: " + next + ", 2027")).toBeInTheDocument();
  }
  expect(screen.queryByText("Redo")).toBeNull();
  expect(cell(/2027-02-18 N/)).toBeInTheDocument();
  for (let i=0;i<3;i++) {
    fireEvent.click(screen.getByText("Undo"));
    fireEvent.click(screen.getByText("Undo pattern"));
  }
  fireEvent.click(cell(/Add duty on Friday, January 1, 2027/));
  expect(cell(/2027-01-01 N/)).toBeInTheDocument();
  expect(screen.queryByText("Redo")).toBeNull();
  fireEvent.keyDown(window,{key:"Escape"});
  expect(screen.queryByText("Done")).toBeNull();
}, 30000);

it("holds and drags across dates on touch, previews before pasting and redoes from Shift pattern", () => {
  renderCalendar();
  vi.useFakeTimers();
  const start = screen.getByLabelText(/2026-12-08 N/);
  const end = screen.getByLabelText(/2026-12-31 OFF/);
  const hit = vi.fn(() => end);
  Object.defineProperty(document,"elementFromPoint",{configurable:true,value:hit});
  const begin = () => fireEvent.touchStart(start,{ touches:[{ clientX:65,clientY:180 }] });
  const drag = () => fireEvent.touchMove(start,{ cancelable:true,touches:[{ clientX:185,clientY:530 }] });
  try {
    begin();
    expect(drag()).toBe(true); // A quick swipe scrolls, even if the finger stays down.
    vi.advanceTimersByTime(400);
    fireEvent.touchEnd(start);
    expect(screen.queryByText("Multi-paste")).toBeNull();
    begin();
    act(() => vi.advanceTimersByTime(400));
    expect(drag()).toBe(false);
    expect(document.querySelectorAll("[data-selected]")).toHaveLength(24);
    fireEvent.touchEnd(start);
    expect(screen.getByText(/24 days copied/)).toBeInTheDocument();
  } finally {
    Reflect.deleteProperty(document,"elementFromPoint");
    vi.useRealTimers();
  }
  const jan = screen.getByLabelText(/Add duty on Friday, January 1, 2027/);
  fireEvent.pointerDown(jan,{pointerType:"touch"});
  fireEvent.click(jan,{detail:1});
  expect(screen.queryByLabelText(/2027-01-01 N/)).toBeNull();
  fireEvent.click(screen.getByText("Paste"));
  fireEvent.click(screen.getByText("Undo"));
  fireEvent.click(screen.getByText("Undo pattern"));
  fireEvent.click(screen.getByText("Done"));
  fireEvent.click(screen.getByLabelText("Dismiss pattern notice"));
  fireEvent.click(screen.getByLabelText("Shift pattern"));
  fireEvent.click(screen.getByText("Redo pattern"));
  fireEvent.click(screen.getByText("Redo pattern"));
  expect(screen.getByLabelText(/2027-01-01 N/)).toBeInTheDocument();
  expect(screen.getByLabelText(/2027-01-04 AL/)).toBeInTheDocument();
  expect(screen.getByText("Pattern redone")).toBeInTheDocument();
}, 30000);

it("drags immediately in Copy dates, auto-scrolls near the edge and cancels an interrupted touch", () => {
  renderCalendar();
  fireEvent.click(screen.getByLabelText("Shift pattern"));
  fireEvent.click(screen.getByText("Copy dates"));
  const first = screen.getByLabelText(/2026-12-24 E/);
  const last = screen.getByLabelText(/2026-12-31 OFF/);
  const view = screen.getByLabelText("Month view");
  vi.spyOn(view,"getBoundingClientRect").mockReturnValue({bottom:600} as DOMRect);
  const hit = vi.fn(() => last);
  Object.defineProperty(document,"elementFromPoint",{configurable:true,value:hit});
  const drag = () => {
    fireEvent.touchStart(first,{touches:[{clientX:120,clientY:450}]});
    fireEvent.touchMove(first,{cancelable:true,touches:[{clientX:120,clientY:590}]});
  };
  try {
    drag();
    expect(view.scrollTop).toBeGreaterThan(0);
    expect(document.querySelectorAll("[data-selected]")).toHaveLength(8);
    fireEvent.touchCancel(first);
    expect(document.querySelectorAll("[data-selected]")).toHaveLength(0);
    expect(screen.queryByText("Multi-paste")).toBeNull();
    drag();
    fireEvent.touchEnd(first);
    expect(screen.getByText(/8 days copied/)).toBeInTheDocument();
  } finally {
    Reflect.deleteProperty(document,"elementFromPoint");
    vi.restoreAllMocks();
  }
}, 30000);

it("previews a touch target until confirmed, cancels safely, and leaves the clipboard active across months", () => {
  renderCalendar();
  const tap = (label: RegExp) => {
    const button = screen.getByLabelText(label);
    fireEvent.pointerDown(button,{pointerType:"touch",button:0});
    fireEvent.pointerUp(button,{pointerType:"touch"});
    fireEvent.click(button,{detail:1});
  };
  fireEvent.click(screen.getByLabelText("Shift pattern"));
  fireEvent.click(screen.getByText("Copy dates"));
  tap(/2026-12-24 E/);
  tap(/2026-12-31 OFF/);
  tap(/Add duty on Friday, January 1, 2027/);
  expect(screen.queryByLabelText(/2027-01-01 E/)).toBeNull();
  expect(screen.getByText(/Paste 7 ·/)).toBeInTheDocument();
  fireEvent.click(screen.getByText("Paste"));
  expect(screen.getByLabelText(/2027-01-01 E/)).toBeInTheDocument();
  tap(/Add duty on Saturday, January 9, 2027/);
  const forward = document.querySelector('.toolbar [aria-label="Next month"]')!;
  fireEvent.click(forward);
  expect(screen.queryByText("Paste")).toBeNull();
  tap(/Add duty on Monday, February 1, 2027/);
  fireEvent.click(screen.getByText("Done"));
  expect(screen.queryByLabelText(/2027-02-01 E/)).toBeNull();
  expect(screen.queryByText("Multi-paste")).toBeNull();
  fireEvent.click(screen.getByText("Undo"));
  expect(screen.getByText(/Remove 7 generated entries/)).toBeInTheDocument();
}, 30000);

it("requires a choice for ambiguous OFF history and previews multiple months before adding", () => {
  const [off] = generateShiftPattern("2026-12-31", "2026-12-31", 7);
  const { onContinue, onPaste } = openModal([{ ...off, cycleIndex: undefined }]);
  expect(button("Add to calendar")).toBeDisabled();
  change("Starting shift", "8");
  change("Fill calendar through", "2027-02-02");
  fireEvent.click(button("Next preview month"));
  expect(screen.getByLabelText("Feb 1, 2027: OFF (new)")).toBeInTheDocument();
  expect(screen.getByLabelText("Feb 2, 2027: L (new)")).toBeInTheDocument();
  expect(onContinue).not.toHaveBeenCalled();
  fireEvent.click(button("Add to calendar"));
  expect(onContinue).toHaveBeenCalledWith(generateShiftPattern("2027-01-01", "2027-02-02", 8));
  expect(onPaste).not.toHaveBeenCalled();
});

it("blocks invalid and full ranges, and cancel does not write any duties", () => {
  const { onContinue, onClose, onPaste } = openModal(generateShiftPattern("2026-08-02", "2026-12-31"));
  change("Fill calendar through", "2026-12-31");
  expect(screen.getByRole("alert")).toHaveTextContent("on or after");
  expect(button("Add to calendar")).toBeDisabled();
  change("Start from", "2026-12-29");
  expect(screen.getByRole("status")).toHaveTextContent("No empty dates");
  expect(button("Add to calendar")).toBeDisabled();
  change("Fill calendar through", "2027-01-02");
  expect(button("Add to calendar")).toBeEnabled();
  fireEvent.click(button("Cancel"));
  expect(onClose).toHaveBeenCalledOnce();
  expect(onContinue).not.toHaveBeenCalled();
  expect(onPaste).not.toHaveBeenCalled();
});

it("keeps the existing restart action separate from continuation", () => {
  const { onContinue, onPaste } = openModal([]);
  fireEvent.click(button("Restart cycle"));
  expect(screen.getByLabelText("Paste from")).toHaveValue("2027-01-01");
  expect(screen.getByLabelText("Fill calendar through")).toHaveValue("2027-01-31");
  change("Paste from", "2026-09-01");
  change("Fill calendar through", "2026-09-30");
  fireEvent.click(button("Paste to calendar"));
  expect(onPaste).toHaveBeenCalledWith("2026-09-01", "2026-09-30");
  expect(onContinue).not.toHaveBeenCalled();
});
