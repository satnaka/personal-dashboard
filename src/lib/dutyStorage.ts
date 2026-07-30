import type { DutyShift, SalarySettings } from "./duty";
import {
  DEFAULT_PATTERN_END,
  DEFAULT_PATTERN_START,
  DEFAULT_SALARY_SETTINGS,
  generateShiftPattern,
  getRosterTimes,
  isRosterShiftType
} from "./duty";

const SHIFT_STORAGE_KEY = "shiftbook.duty-shifts.v1";
const SALARY_STORAGE_KEY = "shiftbook.salary-settings.v1";
const PATTERN_SEED_KEY = "shiftbook.pattern-seed.v1";
const PATTERN_SEED_VERSION = "aug-dec-2026";
const PATTERN_TIMES_KEY = "shiftbook.pattern-times.v1";
const PATTERN_TIMES_VERSION = "0700-1530-1500-2330-2300-0730";

function sortShifts(shifts: DutyShift[]) {
  return [...shifts].sort((a, b) =>
    `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`)
  );
}

function normalizeStoredShifts(value: unknown): DutyShift[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((entry): entry is DutyShift => Boolean(entry && typeof entry === "object"))
    .map((entry) =>
      (entry as unknown as { type?: string }).type === "day"
        ? { ...entry, type: "early" as const }
        : entry
    );
}

export function loadDutyShifts(): DutyShift[] {
  let storedShifts: DutyShift[] = [];

  try {
    const stored = localStorage.getItem(SHIFT_STORAGE_KEY);
    if (stored) {
      storedShifts = normalizeStoredShifts(JSON.parse(stored));
    }
  } catch {
    storedShifts = [];
  }

  if (localStorage.getItem(PATTERN_SEED_KEY) !== PATTERN_SEED_VERSION) {
    const preservedShifts = storedShifts.filter(
      (shift) =>
        shift.date < DEFAULT_PATTERN_START ||
        shift.date > DEFAULT_PATTERN_END ||
        !isRosterShiftType(shift.type)
    );
    localStorage.setItem(PATTERN_SEED_KEY, PATTERN_SEED_VERSION);
    return sortShifts([
      ...preservedShifts,
      ...generateShiftPattern(DEFAULT_PATTERN_START, DEFAULT_PATTERN_END)
    ]);
  }

  if (localStorage.getItem(PATTERN_TIMES_KEY) !== PATTERN_TIMES_VERSION) {
    const migratedShifts = storedShifts.map((shift) => {
      if (shift.source !== "pattern" || !isRosterShiftType(shift.type)) {
        return shift;
      }

      return { ...shift, ...getRosterTimes(shift.type) };
    });
    localStorage.setItem(PATTERN_TIMES_KEY, PATTERN_TIMES_VERSION);
    return sortShifts(migratedShifts);
  }

  return sortShifts(storedShifts);
}

export function persistDutyShifts(shifts: DutyShift[]) {
  localStorage.setItem(SHIFT_STORAGE_KEY, JSON.stringify(shifts));
}

export function loadSalarySettings(): SalarySettings {
  try {
    const stored = localStorage.getItem(SALARY_STORAGE_KEY);
    if (!stored) {
      return DEFAULT_SALARY_SETTINGS;
    }

    const parsed = JSON.parse(stored) as Partial<SalarySettings>;
    const totalSalary = Number(parsed.totalSalary);
    const basicSalary = Number(parsed.basicSalary);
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
  } catch {
    return DEFAULT_SALARY_SETTINGS;
  }
}

export function persistSalarySettings(settings: SalarySettings) {
  localStorage.setItem(SALARY_STORAGE_KEY, JSON.stringify(settings));
}
