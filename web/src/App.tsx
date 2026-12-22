import { useEffect, useMemo, useState } from "react";
import { rotate, revoke, ApiError } from "./api";
import { Activity } from "./components/Activity";
import { SkipLink } from "./components/SkipLink";
import { Availability } from "./components/Availability";
import { Demo } from "./components/Demo";
import { Login } from "./components/Login";
import { WorkspaceNav, ROUTES } from "./components/WorkspaceNav";
import { Logo } from "./components/Logo";
import { MyShifts } from "./components/MyShifts";
import { Results } from "./components/Results";
import { Schedule } from "./components/Schedule";
import { Swaps } from "./components/Swaps";
import { SyncBadge } from "./components/SyncBadge";
import { Ctx } from "./context";
import { Device, localStore } from "./device";
import { newId } from "./format";
import { useOrganization } from "./useOrganization";
import type { Session } from "./types";

function readSession(): Session | undefined {
  const raw = localStorage.getItem("rota:session");
  if (!raw) return undefined;
  try {
    const session = JSON.parse(raw) as Session;
    return session && (session.refreshToken || Date.parse(session.expiresAt) > Date.now()) ? session : undefined;
  } catch {
    return undefined;
  }
}

function useRoute(): string {
  const [route, setRoute] = useState(location.hash.replace("#/", ""));
  useEffect(() => {
    const listener = () => setRoute(location.hash.replace("#/", ""));
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);
  return route;
}

function Header({ nav, controls }: { nav?: React.ReactNode; controls?: React.ReactNode }) {
  return (
    <>
      <SkipLink />
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#/schedule" aria-label="Rota home"><Logo /><span>Rota</span></a>
          {nav}
          {controls && <div className="topbar-right">{controls}</div>}
        </div>
      </header>
    </>
  );
}

export function App() {
  const route = useRoute();
  const [session, setSession] = useState(readSession);
  const { org, failed, retry } = useOrganization(session?.personId);
  const [orgError, setOrgError] = useState(false);
  const [device, setDevice] = useState<Device | undefined>();

  useEffect(() => {
    if (!session || !org) return undefined;
    setOrgError(false);
    let opened: Device | undefined;
    let cancelled = false;
    const key = `rota:client:${session.personId}`;
    const clientId = localStorage.getItem(key) ?? newId(`web-${session.personId}`);
    localStorage.setItem(key, clientId);
    Device.open({ token: session.token, personId: session.personId, org, clientId, store: localStore(`rota:replica:${clientId}`) })
      .then((created) => { if (cancelled) created.close(); else { opened = created; setDevice(created); void created.sync(); } })
      .catch(() => { if (!cancelled) setOrgError(true); });
    return () => { cancelled = true; opened?.close(); setDevice(undefined); };
  }, [session, org]);

  const signIn = (next: Session) => { localStorage.setItem("rota:session", JSON.stringify(next)); setSession(next); };
  const signOut = () => {
    if (session?.refreshToken) void revoke(session.refreshToken).catch(() => {});
    localStorage.removeItem("rota:session");
    setSession(undefined);
    location.hash = "#/schedule";
  };

  useEffect(() => {
    if (!session?.refreshToken) return;
    const current = session.refreshToken;
    let closed = false;
    const renew = async () => {
      const saved = readSession();
      if (closed) return;
      if (saved?.refreshToken !== current) return setSession(saved);
      try {
        const next = await rotate(current);
        if (!closed && readSession()?.refreshToken === current) signIn(next);
      } catch (error) {
        if (closed) return;
        if (error instanceof ApiError && error.status === 401) {
          const latest = readSession();
          if (latest?.refreshToken !== current) setSession(latest);
          else signOut();
        } else timer = window.setTimeout(attempt, 30000);
      }
    };
    const attempt = () => navigator.locks ? navigator.locks.request("rota:renew", renew) : renew();
    let timer = window.setTimeout(attempt, Math.max(0, Date.parse(session.expiresAt) - Date.now() - 60000));
    return () => { closed = true; window.clearTimeout(timer); };
  }, [session]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === "rota:session" || event.key === null) setSession(readSession());
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  const ctx = useMemo(() => {
    const me = org?.people.find((p) => p.id === session?.personId);
    return org && device && me && session && device.personId === session.personId ? { org, device, me, token: session.token } : undefined;
  }, [org, device, session]);

  if (route === "demo" || route === "results") {
    return (
      <>
        <Header
          nav={
            <nav className="tabs" aria-label="Primary">
              <a href="#/schedule">App</a>
              <a href="#/demo" aria-current={route === "demo" ? "page" : undefined}>Two-phone demo</a>
              <a href="#/results" aria-current={route === "results" ? "page" : undefined}>Results</a>
            </nav>
          }
        />
        <main id="main-content" tabIndex={-1} className={`page ${route === "demo" ? "demo-page" : "results-page"}`}>
          {route === "demo" ? <Demo /> : <Results />}
        </main>
      </>
    );
  }
  if (!session) return <Login onLogin={signIn} />;
  if (failed || orgError) {
    return (
      <>
        <Header />
        <main id="main-content" tabIndex={-1} className="page">
          <div className="empty">
            <h1>Cannot reach the server</h1>
            <p className="banner bad" role="alert">Start the demo with npm run demo, then retry.</p>
            <button className="btn" type="button" onClick={() => { setOrgError(false); retry(); }}>Retry</button>
          </div>
        </main>
      </>
    );
  }
  if (!ctx) {
    return (
      <>
        <Header />
        <main id="main-content" tabIndex={-1} className="page">
          <div className="empty"><h1>Your schedule</h1><p className="muted" role="status">Loading your schedule…</p></div>
        </main>
      </>
    );
  }

  const defaultRoute = ctx.me.kind === "staff" ? "mine" : "schedule";
  const current = ROUTES.some((item) => item.id === route && (!item.staffOnly || ctx.me.kind === "staff")) ? route : defaultRoute;
  return (
    <Ctx.Provider value={ctx}>
      <Header
        nav={<WorkspaceNav current={current} staff={ctx.me.kind === "staff"} />}
        controls={
          <>
            <span className="who" aria-label={`Signed in as ${ctx.me.name}, ${ctx.me.kind}`}>
              {ctx.me.name} <span className="muted">({ctx.me.kind})</span>
            </span>
            <button className="btn small" type="button" onClick={signOut}>Sign out</button>
          </>
        }
      />
      <main id="main-content" tabIndex={-1} className={`page workspace ${current === "pending" ? "pending-page" : "withside"}`}>
        <div className="workspace-sync"><SyncBadge device={ctx.device} /></div>
        <div className="workspace-main" key={current}>
          {current === "schedule" && <Schedule />}
          {current === "available" && <Schedule available />}
          {current === "mine" && <MyShifts />}
          {current === "swaps" && <Swaps />}
          {current === "availability" && <Availability />}
          {current === "pending" && <Activity standalone />}
        </div>
        {current !== "pending" && <Activity />}
      </main>
    </Ctx.Provider>
  );
}
