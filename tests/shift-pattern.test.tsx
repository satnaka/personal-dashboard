import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DutyDashboard } from "../src/components/DutyDashboard";
import { ShiftPatternModal } from "../src/components/ShiftPatternModal";
import { createDefaultDashboardState } from "../src/lib/dashboardState";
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

it("previews the next month, keeps leave and resumes again from the updated calendar", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 27, 12));
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  const demo = createDefaultDashboardState("light");
  demo.shifts.push({ ...demo.shifts[0], date: "2027-01-04", type: "al", id: "leave" });
  function Calendar() {
    const [shifts, setShifts] = useState(demo.shifts);
    return <DutyDashboard user={{username:"demo", displayName:"Test"}} theme="light"
      onThemeChange={vi.fn()} onLogout={vi.fn()} shifts={shifts} setShifts={setShifts}
      salary={demo.salary} setSalary={vi.fn()} />;
  }
  render(<Calendar />);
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
}, 20000);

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
  const { onContinue, onClose, onPaste } = openModal(createDefaultDashboardState("dark").shifts);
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
  fireEvent.click(button("Copy & paste"));
  change("Paste from", "2026-09-01");
  change("Fill calendar through", "2026-09-30");
  fireEvent.click(button("Paste to calendar"));
  expect(onPaste).toHaveBeenCalledWith("2026-09-01", "2026-09-30");
  expect(onContinue).not.toHaveBeenCalled();
});
