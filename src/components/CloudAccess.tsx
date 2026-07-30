import { useEffect, useRef, useState } from "react";
import { Cloud, LoaderCircle } from "lucide-react";
import type { CloudAuthRequest } from "../lib/cloudStorage";

type AccessMode = "login" | "register";

interface CloudAccessProps {
  busy: boolean;
  error: string;
  onAuthenticate: (request: CloudAuthRequest) => Promise<void>;
  onModeChange: () => void;
}

export function CloudAccess({
  busy,
  error,
  onAuthenticate,
  onModeChange
}: CloudAccessProps) {
  const [mode, setMode] = useState<AccessMode>("login");
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [registerUsername, setRegisterUsername] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const loginUsernameRef = useRef<HTMLInputElement>(null);
  const displayNameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focusTarget =
      mode === "login" ? loginUsernameRef.current : displayNameRef.current;
    focusTarget?.focus({ preventScroll: true });
  }, [mode]);

  function changeMode(nextMode: AccessMode) {
    if (busy || nextMode === mode) {
      return;
    }
    onModeChange();
    setMode(nextMode);
  }

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !loginUsername.trim() || !loginPassword) {
      return;
    }
    await onAuthenticate({
      mode: "login",
      username: loginUsername,
      password: loginPassword
    });
  }

  async function handleRegistration(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      busy ||
      !displayName.trim() ||
      !registerUsername.trim() ||
      registerPassword.length < 10
    ) {
      return;
    }
    await onAuthenticate({
      mode: "register",
      displayName,
      username: registerUsername,
      password: registerPassword
    });
  }

  return (
    <main className="cloud-gate">
      <section
        className={`access-shell is-${mode}`}
        aria-labelledby={`${mode}-title`}
      >
        <aside className="access-context">
          <div className="cloud-gate-brand">
            <span className="brand-mark">P</span>
            <strong>PERSONAL DASHBOARD</strong>
          </div>

          <div className="access-context-copy">
            <span className="access-kicker">
              <Cloud size={14} />
              Cloud account
            </span>
            <h1>Duty records follow your account.</h1>
            <p>
              Your roster, overtime entries, pay settings, and theme stay together
              on every device.
            </p>
          </div>

          <div className="access-mode-switch" aria-label="Account access" role="tablist">
            <span className="access-mode-indicator" aria-hidden="true" />
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => changeMode("login")}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => changeMode("register")}
            >
              Create account
            </button>
          </div>

          <small className="access-storage-note">Private data stored in Cloudflare D1</small>
        </aside>

        <div className="access-form-viewport">
          <div className="access-form-track">
            <section className="access-form-panel" aria-hidden={mode !== "login"}>
              <header>
                <span>Account access</span>
                <h2 id="login-title">Sign in</h2>
                <p>Continue to your duty calendar.</p>
              </header>
              <form onSubmit={handleLogin}>
                <label>
                  Username
                  <input
                    ref={loginUsernameRef}
                    name="username"
                    value={loginUsername}
                    onChange={(event) => setLoginUsername(event.target.value)}
                    autoComplete="username"
                    disabled={busy || mode !== "login"}
                    required
                  />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    value={loginPassword}
                    onChange={(event) => setLoginPassword(event.target.value)}
                    autoComplete="current-password"
                    disabled={busy || mode !== "login"}
                    required
                  />
                </label>
                {mode === "login" && error ? (
                  <p className="cloud-gate-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={busy || !loginUsername.trim() || !loginPassword}
                >
                  {busy && mode === "login" ? (
                    <LoaderCircle className="is-spinning" size={15} />
                  ) : null}
                  {busy && mode === "login" ? "Signing in…" : "Sign in"}
                </button>
              </form>
            </section>

            <section className="access-form-panel" aria-hidden={mode !== "register"}>
              <header>
                <span>New account</span>
                <h2 id="register-title">Create account</h2>
                <p>Start with the default 2026 shift rotation.</p>
              </header>
              <form onSubmit={handleRegistration}>
                <label>
                  Display name
                  <input
                    ref={displayNameRef}
                    name="name"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    autoComplete="name"
                    maxLength={60}
                    disabled={busy || mode !== "register"}
                    required
                  />
                </label>
                <label>
                  Username
                  <input
                    name="username"
                    value={registerUsername}
                    onChange={(event) => setRegisterUsername(event.target.value)}
                    autoComplete="username"
                    minLength={3}
                    maxLength={40}
                    pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,39}"
                    aria-describedby="username-help"
                    disabled={busy || mode !== "register"}
                    required
                  />
                  <small id="username-help">3–40 letters, numbers, dots, dashes, or underscores</small>
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    value={registerPassword}
                    onChange={(event) => setRegisterPassword(event.target.value)}
                    autoComplete="new-password"
                    minLength={10}
                    maxLength={128}
                    aria-describedby="password-help"
                    disabled={busy || mode !== "register"}
                    required
                  />
                  <small id="password-help">At least 10 characters</small>
                </label>
                {mode === "register" && error ? (
                  <p className="cloud-gate-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={
                    busy ||
                    !displayName.trim() ||
                    !registerUsername.trim() ||
                    registerPassword.length < 10
                  }
                >
                  {busy && mode === "register" ? (
                    <LoaderCircle className="is-spinning" size={15} />
                  ) : null}
                  {busy && mode === "register" ? "Creating account…" : "Create account"}
                </button>
              </form>
            </section>
          </div>
        </div>
      </section>
    </main>
  );
}

export function CloudLoading() {
  return (
    <main className="cloud-loading" aria-live="polite">
      <span className="brand-mark">P</span>
      <LoaderCircle className="is-spinning" size={18} />
      <span>Loading cloud data…</span>
    </main>
  );
}
