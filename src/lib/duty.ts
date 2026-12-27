export const HOURS_PER_MONTH = 192;
export const NIGHT_DIFFERENTIAL_RATE = 45;
export const DEFAULT_PATTERN_START = "2026-08-02";
export const DEFAULT_PATTERN_END = "2026-12-31";
export const SHIFT_PATTERN_TEXT = "6 Early · 2 Off · 6 Night · 2 Off · 6 Late · 2 Off";

export type RosterShiftType = "early" | "night" | "late" | "off";
export type LeaveShiftType = "toil" | "sl" | "al";
export type ShiftType = RosterShiftType | "ext" | "rdot" | LeaveShiftType;

export interface DutyShift {
  id: string;
  date: string;
  type: ShiftType;
  startTime: string;
  endTime: string;
  hours: number;
  nightEligible: boolean;
  notes: string;
  source?: "manual" | "pattern";
  cycleIndex?: number;
}

export interface SalarySettings {
  totalSalary: number;
  basicSalary: number;
  currency: "SAR";
}

export interface ShiftTypeDefinition {
  id: ShiftType;
  label: string;
  shortLabel: string;
  description: string;
}

export const SHIFT_TYPES: ShiftTypeDefinition[] = [
  {
    id: "early",
    label: "Early shift",
    shortLabel: "E",
    description: "07:00–15:30"
  },
  {
    id: "night",
    label: "Night shift",
    shortLabel: "N",
    description: "23:00–07:30"
  },
  {
    id: "late",
    label: "Late shift",
    shortLabel: "L",
    description: "15:00–23:30"
  },
  {
    id: "ext",
    label: "Extension",
    shortLabel: "EXT",
    description: "Hours extending a duty shift"
  },
  {
    id: "rdot",
    label: "Rest day OT",
    shortLabel: "RDOT",
    description: "Overtime worked on a rest day"
  },
  {
    id: "toil",
    label: "Time off in lieu",
    shortLabel: "TOIL",
    description: "Salary-neutral time off in lieu"
  },
  {
    id: "sl",
    label: "Sick leave",
    shortLabel: "SL",
    description: "Salary-neutral sick leave"
  },
  {
    id: "al",
    label: "Annual leave",
    shortLabel: "AL",
    description: "Salary-neutral annual leave"
  },
  {
    id: "off",
    label: "Off day",
    shortLabel: "OFF",
    description: "Scheduled day off"
  }
];

export const SHIFT_PATTERN_CYCLE: readonly RosterShiftType[] = [
  ...Array<RosterShiftType>(6).fill("early"),
  ...Array<RosterShiftType>(2).fill("off"),
  ...Array<RosterShiftType>(6).fill("night"),
  ...Array<RosterShiftType>(2).fill("off"),
  ...Array<RosterShiftType>(6).fill("late"),
  ...Array<RosterShiftType>(2).fill("off")
];

const ROSTER_TIMES: Record<RosterShiftType, { startTime: string; endTime: string }> = {
  early: { startTime: "07:00", endTime: "15:30" },
  night: { startTime: "23:00", endTime: "07:30" },
  late: { startTime: "15:00", endTime: "23:30" },
  off: { startTime: "00:00", endTime: "00:00" }
};

export const DEFAULT_SALARY_SETTINGS: SalarySettings = {
  totalSalary: 0,
  basicSalary: 0,
  currency: "SAR"
};

export function hasSalary(settings: SalarySettings) {
  return settings.totalSalary > 0 || settings.basicSalary > 0;
}

export function calculateOvertime(
  shifts: DutyShift[],
  settings: SalarySettings,
  month: Date
) {
  const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  const monthlyShifts = shifts.filter((shift) => shift.date.startsWith(monthKey));
  const extHours = monthlyShifts
    .filter((shift) => shift.type === "ext")
    .reduce((total, shift) => total + shift.hours, 0);
  const rdotHours = monthlyShifts
    .filter((shift) => shift.type === "rdot")
    .reduce((total, shift) => total + shift.hours, 0);
  const nightCount = monthlyShifts.filter(
    (shift) => shift.nightEligible && !isLeaveShiftType(shift.type)
  ).length;
  const dutyCount = monthlyShifts.filter(
    (shift) =>
      shift.type === "early" || shift.type === "night" || shift.type === "late"
  ).length;
  const overtimeHours = extHours + rdotHours;
  const regularHourlyRate = settings.totalSalary / HOURS_PER_MONTH;
  const premiumRate = (settings.basicSalary / HOURS_PER_MONTH) * 0.5;
  const overtimeRate = regularHourlyRate + premiumRate;
  const overtimeAmount = overtimeRate * overtimeHours;
  const nightDifferential = nightCount * NIGHT_DIFFERENTIAL_RATE;

  return {
    monthlyShifts,
    dutyCount,
    extHours,
    rdotHours,
    overtimeHours,
    nightCount,
    regularHourlyRate,
    premiumRate,
    overtimeRate,
    overtimeAmount,
    nightDifferential,
    totalPayable: settings.totalSalary + overtimeAmount + nightDifferential
  };
}

export function toDateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

export function parseDateKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function getCalendarDays(month: Date) {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const calendarStart = new Date(
    firstDay.getFullYear(),
    firstDay.getMonth(),
    firstDay.getDate() - mondayOffset
  );

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(calendarStart);
    date.setDate(calendarStart.getDate() + index);
    return date;
  });
}

export function isRosterShiftType(type: ShiftType): type is RosterShiftType {
  return type === "early" || type === "night" || type === "late" || type === "off";
}

export function isLeaveShiftType(type: ShiftType): type is LeaveShiftType {
  return type === "toil" || type === "sl" || type === "al";
}

export function getRosterTimes(type: RosterShiftType) {
  return ROSTER_TIMES[type];
}

export function generateShiftPattern(startDate: string, endDate: string, cycleOffset = 0): DutyShift[] {
  const start = parseDateKey(startDate);
  const end = parseDateKey(endDate);

  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    end.getTime() < start.getTime()
  ) {
    return [];
  }

  const shifts: DutyShift[] = [];
  const cursor = new Date(start);
  let cycleIndex = cycleOffset;

  while (cursor.getTime() <= end.getTime()) {
    const position = cycleIndex % SHIFT_PATTERN_CYCLE.length;
    const type = SHIFT_PATTERN_CYCLE[position];
    const date = toDateKey(cursor);
    const times = ROSTER_TIMES[type];
    shifts.push({
      id: `shift-pattern-${date}`,
      date,
      type,
      startTime: times.startTime,
      endTime: times.endTime,
      hours: 0,
      nightEligible: type === "night",
      notes: "",
      source: "pattern",
      cycleIndex: position
    });
    cursor.setDate(cursor.getDate() + 1);
    cycleIndex += 1;
  }

  return shifts;
}

export function formatMoney(value: number) {
  return new Intl.NumberFormat("en-SA", {
    style: "currency",
    currency: "SAR",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

export function formatHours(value: number) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 1,
    maximumFractionDigits: 2
  });
}

export function createShiftId() {
  if ("crypto" in globalThis && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }

  return `shift-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function getShiftDefinition(type: ShiftType) {
  return SHIFT_TYPES.find((definition) => definition.id === type) ?? SHIFT_TYPES[0];
}

export function getUpcomingShift(shifts: DutyShift[], now = new Date()) {
  return shifts
    .filter((shift) => shift.type !== "off" && !isLeaveShiftType(shift.type))
    .map((shift) => {
      const start = parseDateKey(shift.date);
      const [hours, minutes] = shift.startTime.split(":").map(Number);
      start.setHours(hours || 0, minutes || 0, 0, 0);
      return { shift, start };
    })
    .filter(({ start }) => start.getTime() >= now.getTime())
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
}
