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
import { DEFAULT_SALARY_SETTINGS } from "./lib/duty";
import type { CalendarState } from "./lib/patternUndo";
import { LEGACY_DASHBOARD_URL } from "./lib/legacyHandoff";

type BootPhase = "checking" | "locked" | "loading" | "ready";

interface AppProps {
  legacyState: DashboardState | null;
  initialTheme: Theme;
}

export default function App({ legacyState, initialTheme }: AppProps) {
  const [theme, setTheme] = useState<Theme>(legacyState?.theme ?? initialTheme);
  const [calendar, setCalendar] = useState<CalendarState>({shifts: []});
  const [saveError, setSaveError] = useState("");
  const session = useRef<{username: string; revision: string; saved: string} | null>(null);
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

  async function hydrateCloudState(username: string) {
    setBootPhase("loading");
    const remote = await loadCloudState(username);
    const remoteState = normalizeDashboardState(remote.state, theme);
    const nextState =
      legacyStateRef.current ?? remoteState ?? createDefaultDashboardState(theme);

    if (legacyStateRef.current || !remoteState) {
      remote.revision = (await saveCloudState(nextState, username, remote.revision)).updatedAt;
    }

    if (legacyStateRef.current) {
      legacyStateRef.current = null;
      window.location.replace(`${LEGACY_DASHBOARD_URL}?clear=1`);
      return;
    }

    const { shifts, patternUndo, patternRedo } = nextState;
    const nextCalendar = { shifts, patternUndo, patternRedo };
    session.current = { username, revision: remote.revision, saved: JSON.stringify({
      version: 1, ...nextCalendar,
      salary: nextState.salary, theme: nextState.theme
    }) };
    setSaveError("");
    setTheme(nextState.theme);
    setCalendar(nextCalendar);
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
        await hydrateCloudState(sessionUser.username);
      } catch (error) {
        setAccessError(error instanceof Error ? error.message : "Cloud connection failed");
        setBootPhase("locked");
      }
    })();
  }, []);

  useEffect(() => {
    const owner = session.current;
    if (bootPhase !== "ready" || !owner) {
      return;
    }

    const snapshot: DashboardState = {
      version: 1,
      ...calendar,
      salary,
      theme
    };
    const serialized = JSON.stringify(snapshot);
    const timer = window.setTimeout(() => {
      saveQueue.current = saveQueue.current
        .then(async () => {
          if (session.current !== owner || serialized === owner.saved) return;
          const result = await saveCloudState(snapshot, owner.username, owner.revision);
          owner.revision = result.updatedAt;
          owner.saved = serialized;
          if (session.current === owner) setSaveError("");
        })
        .catch((error) => {
          if (session.current !== owner) return;
          if (error instanceof CloudAuthRequiredError) {
            session.current = null;
            setBootPhase("locked");
            setCurrentUser(null);
            setAccessError("Your cloud session expired. Sign in again.");
          } else {
            setSaveError(error instanceof Error ? error.message : "Could not save calendar.");
          }
        });
    }, 100);

    return () => window.clearTimeout(timer);
  }, [bootPhase, salary, calendar, theme]);

  async function handleAuthentication(request: CloudAuthRequest) {
    setAccessBusy(true);
    setAccessError("");
    try {
      const user = await authenticateCloud(request);
      setCurrentUser(user);
      await hydrateCloudState(user.username);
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
      session.current = null;
      setCalendar({shifts: []});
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
      calendar={calendar}
      setCalendar={setCalendar}
      saveError={saveError}
      salary={salary}
      setSalary={setSalary}
    />
  );
}
