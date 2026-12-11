import { useState } from "react";
import { ApiError, login } from "../api";
import { demoAccounts } from "../fixtureAccounts";
import type { Session } from "../types";
import { Logo } from "./Logo";

export function Login({ onLogin }: { onLogin: (session: Session) => void }) {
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
    <main className="login">
      <Logo />
      <h1>Rota</h1>
      <p className="lede">Shift scheduling that keeps working offline and never shows a shift as confirmed until the server has checked it.</p>
      <section className="panel" aria-labelledby="quick">
        <h2 id="quick">Demo cafe: choose who to sign in as</h2>
        <div className="accounts">
          {demoAccounts.map((account) => (
            <button key={account.id} className="btn account" disabled={busy} onClick={() => void attempt(account.username, account.password)}>
              <strong>{account.name}</strong>
              <span className="muted">{account.kind}</span>
            </button>
          ))}
        </div>
      </section>
      <form className="panel" onSubmit={(e) => { e.preventDefault(); void attempt(username, password); }}>
        <h2>Or sign in</h2>
        <div className="formrow">
          <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required /></label>
          <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
          <button className="btn primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </div>
        {error && <p className="banner bad" role="alert">{error}</p>}
      </form>
      <p className="muted"><a href="#/demo">Watch the two-phone conflict demo →</a></p>
    </main>
  );
}
