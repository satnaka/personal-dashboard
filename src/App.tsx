import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CircleDollarSign,
  Cloud,
  CloudOff,
  LoaderCircle,
  LogOut,
  Moon,
  PanelLeft,
  Search,
  Sun
} from "lucide-react";
import { CloudAccess, CloudLoading } from "./components/CloudAccess";
import { DutyDashboard } from "./components/DutyDashboard";
import {
  CloudAuthRequiredError,
  authenticateCloud,
  getCloudSession,
  loadCloudState,
  logoutCloud,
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
type SaveStatus = "saved" | "saving" | "failed";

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
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [navigationCollapsed, setNavigationCollapsed] = useState(
    () => window.innerWidth <= 900
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [payPanelRequest, setPayPanelRequest] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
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
    setSaveStatus("saved");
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

    setSaveStatus("saving");
    const snapshot: DashboardState = {
      version: 1,
      shifts,
      salary,
      theme
    };
    const timer = window.setTimeout(() => {
      saveQueue.current = saveQueue.current
        .then(() => saveCloudState(snapshot))
        .then(() => setSaveStatus("saved"))
        .catch((error) => {
          if (error instanceof CloudAuthRequiredError) {
            setBootPhase("locked");
            setCurrentUser(null);
            setAccessError("Your cloud session expired. Sign in again.");
          } else {
            setSaveStatus("failed");
          }
        });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [bootPhase, salary, shifts, theme]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === "k" &&
        !event.metaKey &&
        !event.ctrlKey &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (navigationCollapsed) {
      return;
    }

    const closeNavigation = (event: KeyboardEvent) => {
      if (event.key === "Escape" && window.matchMedia("(max-width: 900px)").matches) {
        setNavigationCollapsed(true);
      }
    };

    window.addEventListener("keydown", closeNavigation);
    return () => window.removeEventListener("keydown", closeNavigation);
  }, [navigationCollapsed]);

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

  if (bootPhase === "locked") {
    return (
      <CloudAccess
        busy={accessBusy}
        error={accessError}
        onAuthenticate={handleAuthentication}
        onModeChange={() => setAccessError("")}
      />
    );
  }

  const accountName = currentUser?.displayName ?? currentUser?.username ?? "Account";
  const accountInitials = accountName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "PD";

  const syncLabel =
    saveStatus === "saving"
      ? "Saving to Cloudflare"
      : saveStatus === "failed"
        ? "Cloud sync failed"
        : "Saved to Cloudflare";

  const SyncIcon =
    saveStatus === "saving" ? LoaderCircle : saveStatus === "failed" ? CloudOff : Cloud;

  const closeMobileNavigation = () => {
    if (window.matchMedia("(max-width: 900px)").matches) {
      setNavigationCollapsed(true);
    }
  };

  return (
    <div className={`app-shell${navigationCollapsed ? " is-sidebar-collapsed" : ""}`}>
      <aside className="app-sidebar" id="app-navigation">
        <div className="sidebar-brand">
          <span className="brand-mark">P</span>
          <span className="sidebar-label brand-copy">
            <strong>PERSONAL DASHBOARD</strong>
          </span>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <span className="sidebar-section sidebar-label">Workspace</span>
          <button className="sidebar-link is-active" type="button" onClick={closeMobileNavigation}>
            <CalendarDays size={17} />
            <span className="sidebar-label">Calendar</span>
          </button>

          <span className="sidebar-section sidebar-label">Payroll</span>
          <button
            className="sidebar-link"
            type="button"
            onClick={() => {
              setPayPanelRequest((request) => request + 1);
              closeMobileNavigation();
            }}
          >
            <CircleDollarSign size={17} />
            <span className="sidebar-label">Pay summary</span>
          </button>
        </nav>

        <div className="sidebar-account">
          <span className="account-avatar">{accountInitials}</span>
          <span className="sidebar-label account-copy">
            <strong>{accountName}</strong>
            <small>
              <Cloud size={11} />
              @{currentUser?.username}
            </small>
          </span>
          <button
            className="sidebar-label account-signout"
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={14} />
          </button>
        </div>
      </aside>

      <button
        className="sidebar-scrim"
        type="button"
        onClick={() => setNavigationCollapsed(true)}
        aria-label="Close navigation"
        tabIndex={navigationCollapsed ? -1 : 0}
      />

      <main className="app-stage">
        <header className="app-topbar">
          <button
            className="icon-button sidebar-toggle"
            type="button"
            onClick={() => setNavigationCollapsed((collapsed) => !collapsed)}
            aria-label={navigationCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-controls="app-navigation"
            aria-expanded={!navigationCollapsed}
          >
            <PanelLeft size={18} />
          </button>

          <label className="global-search">
            <Search size={16} />
            <input
              ref={searchRef}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search duties..."
              aria-label="Search duties"
            />
            <kbd>K</kbd>
          </label>

          <div className="topbar-actions">
            <span className={`save-status is-${saveStatus}`}>
              <SyncIcon
                className={saveStatus === "saving" ? "is-spinning" : undefined}
                size={12}
              />
              {syncLabel}
            </span>
            <button
              className="icon-button theme-toggle"
              type="button"
              onClick={() => setTheme((current) => (current === "light" ? "dark" : "light"))}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            >
              {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
            </button>
            <span className="topbar-avatar" aria-label={accountName}>
              {accountInitials}
            </span>
          </div>
        </header>

        <div className="app-content">
          <DutyDashboard
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            payPanelRequest={payPanelRequest}
            shifts={shifts}
            setShifts={setShifts}
            salary={salary}
            setSalary={setSalary}
          />
        </div>
      </main>
    </div>
  );
}
