import {
  normalizeDashboardState,
  type DashboardState,
  type Theme
} from "./dashboardState";

export const LEGACY_DASHBOARD_URL =
  "https://personal-duty-dashboard.wmanwar-wmnasir.workers.dev/";
export const PAGES_DASHBOARD_URL = "https://personal-duty-dashboard.pages.dev/";

const LEGACY_HOST = "personal-duty-dashboard.wmanwar-wmnasir.workers.dev";
const SHIFT_STORAGE_KEY = "shiftbook.duty-shifts.v1";
const SALARY_STORAGE_KEY = "shiftbook.salary-settings.v1";
const THEME_STORAGE_KEY = "shiftbook.theme.v1";
const LEGACY_KEYS = [
  SHIFT_STORAGE_KEY,
  SALARY_STORAGE_KEY,
  THEME_STORAGE_KEY,
  "shiftbook.pattern-seed.v1",
  "shiftbook.pattern-times.v1"
];

function encodePayload(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function decodePayload(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}

function readJson(key: string) {
  const value = localStorage.getItem(key);
  return value ? (JSON.parse(value) as unknown) : null;
}

export function runLegacyOriginHandoff() {
  if (window.location.hostname !== LEGACY_HOST) {
    return false;
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get("clear") === "1") {
    LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
    window.location.replace(PAGES_DASHBOARD_URL);
    return true;
  }

  try {
    const shifts = readJson(SHIFT_STORAGE_KEY);
    const salary = readJson(SALARY_STORAGE_KEY);
    const theme = localStorage.getItem(THEME_STORAGE_KEY);
    if (shifts || salary || theme) {
      const payload = encodePayload({ version: 1, shifts: shifts ?? [], salary, theme });
      window.location.replace(`${PAGES_DASHBOARD_URL}#legacy=${payload}`);
      return true;
    }
  } catch {
    // A malformed legacy record should not prevent access to the new dashboard.
  }

  window.location.replace(PAGES_DASHBOARD_URL);
  return true;
}

export function consumeLegacyHandoff(fallbackTheme: Theme): DashboardState | null {
  const hash = window.location.hash;
  if (!hash.startsWith("#legacy=")) {
    return null;
  }

  try {
    const payload = decodePayload(hash.slice("#legacy=".length));
    return normalizeDashboardState(payload, fallbackTheme);
  } catch {
    return null;
  } finally {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  }
}
