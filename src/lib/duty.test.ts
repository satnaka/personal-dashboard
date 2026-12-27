import { describe, expect, it } from "vitest";
import { automaticPay } from "./payroll";
import {
  calculateOvertime,
  DEFAULT_PATTERN_END,
  DEFAULT_PATTERN_START,
  generateShiftPattern,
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
  it.each([
    [3.5, 8.5, 12, 100000],
    [4, 8.5, 12.5, 104167],
    [3.5, 6, 9.5, 79167]
  ])("uses saved EXT %sh and RDOT %sh in both pay summary and payroll", (ext, rdot, total, cents) => {
    const duties = [{...shifts[0], hours:ext}, {...shifts[1], hours:rdot}];
    const summary = calculateOvertime(duties, settings, new Date(2026, 6, 1));
    expect(summary.overtimeHours).toBe(total);
    expect(Math.round(summary.overtimeAmount * 100)).toBe(cents);
    expect(automaticPay(["2026-07"], duties, settings)[0]).toMatchObject({
      overtime:cents, amount:settings.totalSalary * 100 + cents
    });
  });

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

  it("keeps TOIL, sick leave, and annual leave salary-neutral", () => {
    const leaveEntries: DutyShift[] = (["toil", "sl", "al"] as const).map(
      (type, index) => ({
        id: `leave-${type}`,
        date: `2026-07-${String(20 + index).padStart(2, "0")}`,
        type,
        startTime: "23:00",
        endTime: "07:30",
        hours: 12,
        nightEligible: true,
        notes: ""
      })
    );

    const result = calculateOvertime(leaveEntries, settings, new Date(2026, 6, 1));

    expect(result.dutyCount).toBe(0);
    expect(result.overtimeHours).toBe(0);
    expect(result.nightCount).toBe(0);
    expect(result.overtimeAmount).toBe(0);
    expect(result.nightDifferential).toBe(0);
    expect(result.totalPayable).toBe(settings.totalSalary);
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

describe("rotating shift pattern", () => {
  const pattern = generateShiftPattern(DEFAULT_PATTERN_START, DEFAULT_PATTERN_END);

  it("plots the requested rotation from 2 August through 31 December", () => {
    expect(pattern).toHaveLength(152);
    expect(pattern[0]).toMatchObject({
      date: "2026-08-02",
      type: "early",
      startTime: "07:00",
      endTime: "15:30"
    });
    expect(pattern[pattern.length - 1]).toMatchObject({
      date: "2026-12-31",
      type: "off"
    });
  });

  it("repeats six Early, two Off, six Night, two Off, six Late, two Off", () => {
    const expectedDates = new Map([
      ["2026-08-07", "early"],
      ["2026-08-08", "off"],
      ["2026-08-09", "off"],
      ["2026-08-10", "night"],
      ["2026-08-15", "night"],
      ["2026-08-16", "off"],
      ["2026-08-17", "off"],
      ["2026-08-18", "late"],
      ["2026-08-23", "late"],
      ["2026-08-24", "off"],
      ["2026-08-25", "off"],
      ["2026-08-26", "early"],
      ["2026-08-31", "early"]
    ]);

    expectedDates.forEach((type, date) => {
      expect(pattern.find((shift) => shift.date === date)?.type).toBe(type);
    });
  });

  it("marks only Night shifts for the night differential", () => {
    expect(pattern.filter((shift) => shift.nightEligible)).toHaveLength(
      pattern.filter((shift) => shift.type === "night").length
    );
    expect(pattern.find((shift) => shift.date === "2026-08-10")).toMatchObject({
      startTime: "23:00",
      endTime: "07:30",
      nightEligible: true
    });
  });
});
