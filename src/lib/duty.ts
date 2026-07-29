export const HOURS_PER_MONTH = 192;
export const NIGHT_DIFFERENTIAL_RATE = 45;

export type ShiftType = "day" | "night" | "ext" | "rdot" | "off";

export interface DutyShift {
  id: string;
  date: string;
  type: ShiftType;
  startTime: string;
  endTime: string;
  hours: number;
  nightEligible: boolean;
  notes: string;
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
    id: "day",
    label: "Day duty",
    shortLabel: "DAY",
    description: "Scheduled daytime duty"
  },
  {
    id: "night",
    label: "Night duty",
    shortLabel: "NGT",
    description: "Scheduled night duty"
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
    id: "off",
    label: "Rest day",
    shortLabel: "OFF",
    description: "Scheduled rest day"
  }
];

export const DEFAULT_SALARY_SETTINGS: SalarySettings = {
  totalSalary: 12000,
  basicSalary: 8000,
  currency: "SAR"
};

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
  const nightCount = monthlyShifts.filter((shift) => shift.nightEligible).length;
  const dutyCount = monthlyShifts.filter(
    (shift) => shift.type === "day" || shift.type === "night"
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
    .filter((shift) => shift.type !== "off")
    .map((shift) => {
      const start = parseDateKey(shift.date);
      const [hours, minutes] = shift.startTime.split(":").map(Number);
      start.setHours(hours || 0, minutes || 0, 0, 0);
      return { shift, start };
    })
    .filter(({ start }) => start.getTime() >= now.getTime())
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
}
