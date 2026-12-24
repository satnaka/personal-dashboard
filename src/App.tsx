import { useEffect, useRef, useState } from "react";
import { CloudAccess, CloudLoading } from "./components/CloudAccess";
import { DutyDashboard } from "./components/DutyDashboard";
import {
  CloudAuthRequiredError,
  authenticateCloud,
  getCloudSession,
  loadCloudState,
  logoutCloud,
  requestCloudCode,
  saveCloudState,
  type CloudAuthRequest,
  type CloudUser
} from "./lib/cloudStorage";
import {
  createDefaultDashboardState,
  normalizeDashboardState,
  type DashboardState,
  type Theme
} from "./lib/dashboardState";
import { DEFAULT_SALARY_SETTINGS, type DutyShift } from "./lib/duty";
import { LEGACY_DASHBOARD_URL } from "./lib/legacyHandoff";

type BootPhase = "checking" | "locked" | "loading" | "ready";

interface AppProps {
  legacyState: DashboardState | null;
  initialTheme: Theme;
}

export default function App({ legacyState, initialTheme }: AppProps) {
  const [theme, setTheme] = useState<Theme>(legacyState?.theme ?? initialTheme);
  const [shifts, setShifts] = useState<DutyShift[]>([]);
  const [salary, setSalary] = useState({ ...DEFAULT_SALARY_SETTINGS });
  const [bootPhase, setBootPhase] = useState<BootPhase>("checking");
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessError, setAccessError] = useState("");
  const [currentUser, setCurrentUser] = useState<CloudUser | null>(null);
  const bootStarted = useRef(false);
  const legacyStateRef = useRef(legacyState);
  const saveQueue = useRef(Promise.resolve());

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  async function hydrateCloudState() {
    setBootPhase("loading");
    const remoteValue = await loadCloudState();
    const remoteState = normalizeDashboardState(remoteValue, theme);
    const nextState =
      legacyStateRef.current ?? remoteState ?? createDefaultDashboardState(theme);

    if (legacyStateRef.current || !remoteState) {
      await saveCloudState(nextState);
    }

    if (legacyStateRef.current) {
      legacyStateRef.current = null;
      window.location.replace(`${LEGACY_DASHBOARD_URL}?clear=1`);
      return;
    }

    setTheme(nextState.theme);
    setShifts(nextState.shifts);
    setSalary(nextState.salary);
    setBootPhase("ready");
  }

  useEffect(() => {
    if (bootStarted.current) {
      return;
    }
    bootStarted.current = true;

    void (async () => {
      try {
        const sessionUser = await getCloudSession();
        if (!sessionUser) {
          setBootPhase("locked");
          return;
        }
        setCurrentUser(sessionUser);
        await hydrateCloudState();
      } catch (error) {
        setAccessError(error instanceof Error ? error.message : "Cloud connection failed");
        setBootPhase("locked");
      }
    })();
  }, []);

  useEffect(() => {
    if (bootPhase !== "ready") {
      return;
    }

    const snapshot: DashboardState = {
      version: 1,
      shifts,
      salary,
      theme
    };
    const timer = window.setTimeout(() => {
      saveQueue.current = saveQueue.current
        .then(async () => {
          await saveCloudState(snapshot);
        })
        .catch((error) => {
          if (error instanceof CloudAuthRequiredError) {
            setBootPhase("locked");
            setCurrentUser(null);
            setAccessError("Your cloud session expired. Sign in again.");
          }
        });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [bootPhase, salary, shifts, theme]);

  async function handleAuthentication(request: CloudAuthRequest) {
    setAccessBusy(true);
    setAccessError("");
    try {
      const user = await authenticateCloud(request);
      setCurrentUser(user);
      await hydrateCloudState();
    } catch (error) {
      setAccessError(
        error instanceof Error && error.message !== "Cloud request failed"
          ? error.message
          : "Cloud account could not be reached."
      );
      setCurrentUser(null);
      setBootPhase("locked");
    } finally {
      setAccessBusy(false);
    }
  }

  async function handleLogout() {
    setAccessBusy(true);
    try {
      await logoutCloud();
    } catch {
      // The local account view should close even if the expired session is already gone.
    } finally {
      setCurrentUser(null);
      setShifts([]);
      setSalary({ ...DEFAULT_SALARY_SETTINGS });
      setAccessError("");
      setBootPhase("locked");
      setAccessBusy(false);
    }
  }

  if (bootPhase === "checking" || bootPhase === "loading") {
    return <CloudLoading />;
  }

  const toggleTheme = () => setTheme(value => value === "light" ? "dark" : "light");

  if (bootPhase === "locked" || !currentUser) {
    return (
      <CloudAccess
        theme={theme}
        onThemeChange={toggleTheme}
        busy={accessBusy}
        error={accessError}
        onRequestCode={requestCloudCode}
        onAuthenticate={handleAuthentication}
        onModeChange={() => setAccessError("")}
      />
    );
  }

  return (
    <DutyDashboard
      user={currentUser}
      onLogout={handleLogout}
      theme={theme}
      onThemeChange={toggleTheme}
      shifts={shifts}
      setShifts={setShifts}
      salary={salary}
      setSalary={setSalary}
    />
  );
}
