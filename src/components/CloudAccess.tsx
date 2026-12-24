import { useEffect, useRef, useState } from "react";
import { Delete, LoaderCircle, Moon, Sun } from "lucide-react";
import type { CloudAuthRequest } from "../lib/cloudStorage";
import type { Theme } from "../lib/dashboardState";

interface CloudAccessProps {
  theme: Theme;
  onThemeChange: () => void;
  busy: boolean;
  error: string;
  onRequestCode: (email: string) => Promise<void>;
  onAuthenticate: (request: CloudAuthRequest) => Promise<void>;
  onModeChange: () => void;
}

const letters = ["", "", "ABC", "DEF", "GHI", "JKL", "MNO", "PQRS", "TUV", "WXYZ"];

export function CloudAccess({
  busy, error, onRequestCode, onAuthenticate, onModeChange, theme, onThemeChange
}: CloudAccessProps) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const disabled = busy || sending;

  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown(seconds => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (sent && !disabled) input.current?.focus({ preventScroll: true });
  }, [sent, disabled]);

  function clearErrors() {
    setNotice("");
    onModeChange();
  }

  async function send() {
    if (disabled || cooldown) return;
    setSending(true);
    clearErrors();
    try {
      await onRequestCode(email.trim());
      setSent(true);
      setCode("");
      setCooldown(60);
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Could not request a code. Try again.");
    } finally {
      setSending(false);
    }
  }

  async function enter(value: string) {
    if (disabled) return;
    clearErrors();
    input.current?.focus({ preventScroll: true });
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length === 6) {
      try {
        await onAuthenticate({ mode: "verify", email: email.trim(), code: digits });
      } finally {
        setCode("");
      }
    }
  }

  const message = notice || error;
  return (
    <main className="access">
      <button className="icon theme-toggle" onClick={onThemeChange}
        aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}>
        {theme === "light" ? <Moon /> : <Sun />}
      </button>
      <div className="access-panel">
        <div className="brand">PERSONAL DASHBOARD</div>
        {!sent ? (
          <form className="signin" onSubmit={e => { e.preventDefault(); void send(); }}>
            <h1>Sign in</h1>
            <p>Enter your registered email to get a one-time code.</p>
            <label>Email
              <input type="email" name="email" value={email} maxLength={254} readOnly={sending}
                onChange={event => setEmail(event.target.value)} autoComplete="email"
                placeholder="you@example.com" required />
            </label>
            {message && <p className="error" role="alert">{message}</p>}
            <button className="primary-button" disabled={disabled} type="submit">
              {sending ? "Sending…" : "Send code"}
            </button>
          </form>
        ) : (
          <section className="verify" aria-label="Email verification">
            <h1>Enter code</h1>
            <p>Check <strong>{email.trim()}</strong> for a six-digit code.</p>
            <label className="passcode">
              <input ref={input} aria-label="One-time code" type="text" name="code"
                autoComplete="one-time-code" inputMode="none" readOnly={disabled} value={code}
                onChange={e => void enter(e.target.value)}
                onPaste={e => { e.preventDefault(); void enter(e.clipboardData.getData("text")); }} />
              {Array.from({length: 6}, (_, i) => (
                <i key={i} aria-hidden="true" className={code.length > i ? "filled" : ""} />
              ))}
            </label>
            {message && <p className="error" role="alert">{message}</p>}
            <div className="keypad" role="group" aria-label="Number pad">
              {[1,2,3,4,5,6,7,8,9,0].map(n => (
                <button key={n} aria-label={String(n)} disabled={disabled} onClick={() => void enter(code + n)}>
                  {n}{n !== 0 && <span aria-hidden="true">{letters[n]}</span>}
                </button>
              ))}
              <button className="backspace" aria-label="Delete digit" disabled={disabled || !code}
                onClick={() => void enter(code.slice(0,-1))}><Delete size={22} /></button>
            </div>
            <div className="code-actions">
              <button disabled={disabled} onClick={() => {
                setSent(false); setCode(""); setCooldown(0); clearErrors();
              }}>Change email</button>
              <button disabled={disabled || !!cooldown} onClick={send}>
                {busy ? "Verifying…" : sending ? "Sending…" : cooldown ? "Resend in " + cooldown + "s" : "Resend code"}
              </button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

export function CloudLoading() {
  return <main className="loading" aria-label="Loading calendar"><LoaderCircle className="spin" size={22} /></main>;
}
