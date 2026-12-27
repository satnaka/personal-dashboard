import {
  DEFAULT_PATTERN_END,
  DEFAULT_PATTERN_START,
  DEFAULT_SALARY_SETTINGS,
  SHIFT_PATTERN_CYCLE,
  generateShiftPattern,
  getRosterTimes,
  isLeaveShiftType,
  isRosterShiftType,
  type DutyShift,
  type SalarySettings,
  type ShiftType
} from "./duty";

export type Theme = "light" | "dark";

export interface DashboardState {
  version: 1;
  shifts: DutyShift[];
  salary: SalarySettings;
  theme: Theme;
}

const SHIFT_TYPE_IDS = new Set<ShiftType>([
  "early",
  "night",
  "late",
  "ext",
  "rdot",
  "toil",
  "sl",
  "al",
  "off"
]);

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

function normalizeShift(value: unknown): DutyShift | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<DutyShift>;
  const rawType = (value as { type?: string }).type;
  const normalizedType = rawType === "day" ? "early" : rawType;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.date !== "string" ||
    typeof normalizedType !== "string" ||
    !SHIFT_TYPE_IDS.has(normalizedType as ShiftType) ||
    typeof candidate.startTime !== "string" ||
    typeof candidate.endTime !== "string"
  ) {
    return null;
  }

  const type = normalizedType as ShiftType;
  const source = candidate.source === "pattern" ? "pattern" : "manual";
  const leaveEntry = isLeaveShiftType(type);
  const rosterTimes =
    source === "pattern" && isRosterShiftType(type) ? getRosterTimes(type) : null;

  return {
    id: candidate.id.slice(0, 160),
    date: candidate.date.slice(0, 10),
    type,
    startTime: leaveEntry
      ? "00:00"
      : (rosterTimes?.startTime ?? candidate.startTime.slice(0, 5)),
    endTime: leaveEntry
      ? "00:00"
      : (rosterTimes?.endTime ?? candidate.endTime.slice(0, 5)),
    hours:
      !leaveEntry && Number.isFinite(Number(candidate.hours))
        ? Math.max(0, Number(candidate.hours))
        : 0,
    nightEligible: !leaveEntry && Boolean(candidate.nightEligible),
    notes: typeof candidate.notes === "string" ? candidate.notes.slice(0, 1000) : "",
    source,
    cycleIndex: typeof candidate.cycleIndex === "number" && SHIFT_PATTERN_CYCLE[candidate.cycleIndex] === type
      ? candidate.cycleIndex : undefined
  };
}

function normalizeSalary(value: unknown): SalarySettings {
  const candidate =
    value && typeof value === "object" ? (value as Partial<SalarySettings>) : {};
  const totalSalary = Number(candidate.totalSalary);
  const basicSalary = Number(candidate.basicSalary);

  return {
    totalSalary:
      Number.isFinite(totalSalary) && totalSalary >= 0
        ? totalSalary
        : DEFAULT_SALARY_SETTINGS.totalSalary,
    basicSalary:
      Number.isFinite(basicSalary) && basicSalary >= 0
        ? basicSalary
        : DEFAULT_SALARY_SETTINGS.basicSalary,
    currency: "SAR"
  };
}

export function createDefaultDashboardState(theme: Theme): DashboardState {
  return {
    version: 1,
    shifts: generateShiftPattern(DEFAULT_PATTERN_START, DEFAULT_PATTERN_END),
    salary: { ...DEFAULT_SALARY_SETTINGS },
    theme
  };
}

export function normalizeDashboardState(
  value: unknown,
  fallbackTheme: Theme
): DashboardState | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<DashboardState>;
  if (!Array.isArray(candidate.shifts)) {
    return null;
  }

  return {
    version: 1,
    shifts: candidate.shifts.map(normalizeShift).filter((shift): shift is DutyShift => !!shift),
    salary: normalizeSalary(candidate.salary),
    theme: isTheme(candidate.theme) ? candidate.theme : fallbackTheme
  };
}
