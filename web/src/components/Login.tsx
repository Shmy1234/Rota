import { useEffect, useState } from "react";
import { ApiError, login } from "../api";
import type { DemoAccount } from "../fixtureAccounts";
import type { Session } from "../types";
import { Logo } from "./Logo";
import { SkipLink } from "./SkipLink";

type Props = {
  onLogin: (authenticate: () => Promise<Session>) => Promise<void>;
};

export function Login({ onLogin }: Props) {
  const [demoAccounts, setAccounts] = useState<DemoAccount[]>([]);
  useEffect(() => {
    void import("../fixtureAccounts").then((module) => setAccounts(module.demoAccounts)).catch(() => setAccounts([]));
  }, []);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const attempt = async (name: string, secret: string) => {
    setBusy(true);
    setError("");
    try {
      await onLogin(() => login(name, secret));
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
      <SkipLink />
      <main id="main-content" tabIndex={-1} className="login">
        <div className="toolbar login-brand">
          <div className="row">
            <Logo />
            <span className="wordmark">Rota</span>
          </div>
          <nav className="tabs public-tabs" aria-label="Explore Rota">
            <a href="#/demo">Two-phone demo</a>
            <a href="#/results">Results</a>
          </nav>
        </div>
        <div className="login-layout">
          <div className="login-intro">
            <p className="eyebrow">The café schedule</p>
            <h1>Sign in to Rota</h1>
            <p className="lede">View your schedule and claim or swap shifts offline. Claims stay pending until the server responds.</p>
          </div>
          <div className="login-forms">
            {demoAccounts.length > 0 && <section className="panel" aria-labelledby="quick">
          <h2 id="quick">Try a demo account</h2>
          <p className="muted">Demo cafe accounts with fixture passwords for local testing.</p>
          <div className="accounts">
            {demoAccounts.map((account) => (
              <button
                key={account.id}
                type="button"
                className="btn account"
                disabled={busy}
                aria-label={`Sign in as ${account.name} ${account.kind}`}
                onClick={() => void attempt(account.username, account.password)}
              >
                <strong>{account.name}</strong>{" "}
                <span className="muted">{account.kind}</span>
              </button>
            ))}
          </div>
        </section>}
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
          </div>
        </div>
      </main>
    </>
  );
}
