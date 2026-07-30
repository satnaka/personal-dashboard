import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CircleDollarSign,
  HardDrive,
  Moon,
  PanelLeft,
  Search,
  Sun
} from "lucide-react";
import { DutyDashboard } from "./components/DutyDashboard";

type Theme = "light" | "dark";

const THEME_STORAGE_KEY = "shiftbook.theme.v1";

function getInitialTheme(): Theme {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === "light" || saved === "dark") {
    return saved;
  }

  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [navigationCollapsed, setNavigationCollapsed] = useState(
    () => window.innerWidth <= 900
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [payPanelRequest, setPayPanelRequest] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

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

  function openPaySummary() {
    setPayPanelRequest((request) => request + 1);
  }

  return (
    <div className={`app-shell${navigationCollapsed ? " is-sidebar-collapsed" : ""}`}>
      <aside className="app-sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark">S</span>
          <span className="sidebar-label brand-copy">
            <strong>ShiftOps</strong>
            <small>Personal dashboard</small>
          </span>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <span className="sidebar-section sidebar-label">Workspace</span>
          <button className="sidebar-link is-active" type="button">
            <CalendarDays size={17} />
            <span className="sidebar-label">Calendar</span>
          </button>

          <span className="sidebar-section sidebar-label">Payroll</span>
          <button className="sidebar-link" type="button" onClick={openPaySummary}>
            <CircleDollarSign size={17} />
            <span className="sidebar-label">Pay summary</span>
          </button>
        </nav>

        <div className="sidebar-account">
          <span className="account-avatar">WM</span>
          <span className="sidebar-label account-copy">
            <strong>Wan Mohd</strong>
            <small>
              <HardDrive size={11} />
              Saved locally
            </small>
          </span>
        </div>
      </aside>

      <main className="app-stage">
        <header className="app-topbar">
          <button
            className="icon-button sidebar-toggle"
            type="button"
            onClick={() => setNavigationCollapsed((collapsed) => !collapsed)}
            aria-label={navigationCollapsed ? "Expand sidebar" : "Collapse sidebar"}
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
            <span className="save-status">
              <span />
              Saved locally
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
            <span className="topbar-avatar" aria-label="Wan Mohd">
              WM
            </span>
          </div>
        </header>

        <div className="app-content">
          <DutyDashboard
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            payPanelRequest={payPanelRequest}
          />
        </div>
      </main>
    </div>
  );
}
