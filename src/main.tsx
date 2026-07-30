import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import type { Theme } from "./lib/dashboardState";
import { consumeLegacyHandoff, runLegacyOriginHandoff } from "./lib/legacyHandoff";
import "./index.css";

if (!runLegacyOriginHandoff()) {
  const initialTheme: Theme = window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
  const legacyState = consumeLegacyHandoff(initialTheme);

  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App legacyState={legacyState} initialTheme={initialTheme} />
    </React.StrictMode>
  );
}
