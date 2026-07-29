import { describe, expect, it } from "vitest";
import {
  calculateOvertime,
  getCalendarDays,
  type DutyShift,
  type SalarySettings,
  toDateKey
} from "./duty";

const settings: SalarySettings = {
  totalSalary: 12000,
  basicSalary: 8000,
  currency: "SAR"
};

const shifts: DutyShift[] = [
  {
    id: "ext-1",
    date: "2026-07-03",
    type: "ext",
    startTime: "18:00",
    endTime: "20:00",
    hours: 2,
    nightEligible: false,
    notes: ""
  },
  {
    id: "rdot-1",
    date: "2026-07-10",
    type: "rdot",
    startTime: "07:00",
    endTime: "15:00",
    hours: 8,
    nightEligible: false,
    notes: ""
  },
  {
    id: "night-1",
    date: "2026-07-14",
    type: "night",
    startTime: "19:00",
    endTime: "07:00",
    hours: 0,
    nightEligible: true,
    notes: ""
  },
  {
    id: "other-month",
    date: "2026-08-01",
    type: "ext",
    startTime: "18:00",
    endTime: "20:00",
    hours: 2,
    nightEligible: false,
    notes: ""
  }
];

describe("overtime calculation", () => {
  it("uses the salary, premium, and night differential rules from overtime-calc", () => {
    const result = calculateOvertime(shifts, settings, new Date(2026, 6, 1));

    expect(result.extHours).toBe(2);
    expect(result.rdotHours).toBe(8);
    expect(result.overtimeHours).toBe(10);
    expect(result.nightCount).toBe(1);
    expect(result.overtimeRate).toBeCloseTo(83.333333, 5);
    expect(result.overtimeAmount).toBeCloseTo(833.333333, 5);
    expect(result.nightDifferential).toBe(45);
    expect(result.totalPayable).toBeCloseTo(12878.333333, 5);
  });

  it("only includes entries from the visible month", () => {
    const result = calculateOvertime(shifts, settings, new Date(2026, 7, 1));

    expect(result.extHours).toBe(2);
    expect(result.rdotHours).toBe(0);
    expect(result.nightCount).toBe(0);
  });
});

describe("calendar generation", () => {
  it("builds a six-week Monday-first calendar", () => {
    const days = getCalendarDays(new Date(2026, 6, 1));

    expect(days).toHaveLength(42);
    expect(toDateKey(days[0])).toBe("2026-06-29");
    expect(toDateKey(days[41])).toBe("2026-08-09");
  });
});
