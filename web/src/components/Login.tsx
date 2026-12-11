import { useState } from "react";
import { ApiError, login } from "../api";
import { demoAccounts } from "../fixtureAccounts";
import type { Session } from "../types";
import { Logo } from "./Logo";

type Props = {
  onLogin: (session: Session) => void;
  theme: "dark" | "light";
  onTheme: () => void;
};

export function Login({ onLogin, theme, onTheme }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const attempt = async (name: string, secret: string) => {
    setBusy(true);
    setError("");
    try {
      onLogin(await login(name, secret));
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : "unreachable";
      setError(
        code === "invalid_credentials" ? "Wrong username or password."
        : code === "too_many_attempts" ? "Too many attempts. Try again in 15 minutes."
        : "Cannot reach the Rota server. Start it with npm run demo.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <main id="main-content" tabIndex={-1} className="login">
        <div className="toolbar">
          <div className="row">
            <Logo />
            <h1>Rota</h1>
          </div>
          <button
            className="btn small"
            type="button"
            onClick={onTheme}
            aria-pressed={theme === "light"}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
        <p className="lede">Shift scheduling that keeps working offline and never shows a shift as confirmed until the server has checked it.</p>
        <section className="panel" aria-labelledby="quick">
          <h2 id="quick">Demo cafe: choose who to sign in as</h2>
          <div className="accounts">
            {demoAccounts.map((account) => (
              <button
                key={account.id}
                type="button"
                className="btn account"
                disabled={busy}
                aria-label={`Sign in as ${account.name} (${account.kind})`}
                onClick={() => void attempt(account.username, account.password)}
              >
                <strong>{account.name}</strong>
                <span className="muted">{account.kind}</span>
              </button>
            ))}
          </div>
        </section>
        <form
          className="panel"
          aria-labelledby="manual-signin"
          aria-busy={busy}
          onSubmit={(e) => { e.preventDefault(); void attempt(username, password); }}
        >
          <h2 id="manual-signin">Or sign in</h2>
          <div className="formrow">
            <label>
              Username
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "login-error" : undefined}
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "login-error" : undefined}
                required
              />
            </label>
            <button className="btn primary" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          </div>
          {error && <p id="login-error" className="banner bad" role="alert">{error}</p>}
        </form>
        <p className="muted"><a href="#/demo">Watch the two-phone conflict demo →</a></p>
      </main>
    </>
  );
}
