import { useEffect, useMemo, useState } from "react";
import { fetchOrg } from "./api";
import { Activity } from "./components/Activity";
import { SkipLink } from "./components/SkipLink";
import { Availability } from "./components/Availability";
import { Demo } from "./components/Demo";
import { Login } from "./components/Login";
import { Logo } from "./components/Logo";
import { MyShifts } from "./components/MyShifts";
import { Results } from "./components/Results";
import { Schedule } from "./components/Schedule";
import { Swaps } from "./components/Swaps";
import { SyncBadge } from "./components/SyncBadge";
import { Ctx } from "./context";
import { Device, localStore } from "./device";
import { newId } from "./format";
import type { Org, Session } from "./types";

const ROUTES = [
  { id: "schedule", label: "Schedule", staffOnly: false },
  { id: "mine", label: "My shifts", staffOnly: true },
  { id: "swaps", label: "Swaps", staffOnly: false },
  { id: "availability", label: "Availability", staffOnly: false },
] as const;

type Theme = "dark" | "light";

function readTheme(): Theme {
  const saved = localStorage.getItem("rota:theme");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function readSession(): Session | undefined {
  const raw = localStorage.getItem("rota:session");
  if (!raw) return undefined;
  try {
    const session = JSON.parse(raw) as Session;
    return session && Date.parse(session.expiresAt) > Date.now() ? session : undefined;
  } catch {
    return undefined;
  }
}

function useRoute(): string {
  const [route, setRoute] = useState(location.hash.replace("#/", "") || "schedule");
  useEffect(() => {
    const listener = () => setRoute(location.hash.replace("#/", "") || "schedule");
    window.addEventListener("hashchange", listener);
    return () => window.removeEventListener("hashchange", listener);
  }, []);
  return route;
}

function Header({
  nav,
  controls,
  theme,
  onTheme,
}: {
  nav?: React.ReactNode;
  controls?: React.ReactNode;
  theme: Theme;
  onTheme: () => void;
}) {
  return (
    <>
      <SkipLink />
      <header className="topbar">
        <div className="topbar-inner">
        <a className="brand" href="#/schedule" aria-label="Rota home"><Logo /><span>Rota</span></a>
        {nav}
        <div className="topbar-right">
          {controls}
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
        </div>
      </header>
    </>
  );
}

export function App() {
  const route = useRoute();
  const [session, setSession] = useState(readSession);
  const [org, setOrg] = useState<Org | undefined>();
  const [orgError, setOrgError] = useState(false);
  const [device, setDevice] = useState<Device | undefined>();
  const [theme, setTheme] = useState<Theme>(readTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("rota:theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#20221e" : "#f6f4ef");
  }, [theme]);

  const loadOrg = () => { setOrgError(false); fetchOrg().then(setOrg).catch(() => setOrgError(true)); };
  useEffect(loadOrg, []);

  useEffect(() => {
    if (!session || !org) return undefined;
    let opened: Device | undefined;
    let cancelled = false;
    const key = `rota:client:${session.personId}`;
    const clientId = localStorage.getItem(key) ?? newId(`web-${session.personId}`);
    localStorage.setItem(key, clientId);
    Device.open({ token: session.token, personId: session.personId, org, clientId, store: localStore(`rota:replica:${clientId}`) })
      .then((created) => { if (cancelled) created.close(); else { opened = created; setDevice(created); void created.sync(); } })
      .catch(() => setOrgError(true));
    return () => { cancelled = true; opened?.close(); setDevice(undefined); };
  }, [session, org]);

  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");
  const signIn = (next: Session) => { localStorage.setItem("rota:session", JSON.stringify(next)); setSession(next); };
  const signOut = () => { localStorage.removeItem("rota:session"); setSession(undefined); location.hash = "#/schedule"; };
  const ctx = useMemo(() => {
    const me = org?.people.find((p) => p.id === session?.personId);
    return org && device && me ? { org, device, me } : undefined;
  }, [org, device, session]);

  if (route === "demo" || route === "results") {
    return (
      <>
        <Header
          theme={theme}
          onTheme={toggleTheme}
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
  if (orgError) {
    return (
      <>
        <Header theme={theme} onTheme={toggleTheme} />
        <main id="main-content" tabIndex={-1} className="page">
          <div className="empty">
            <h1>Cannot reach the server</h1>
            <p className="banner bad" role="alert">Start the demo with npm run demo, then retry.</p>
            <button className="btn" type="button" onClick={loadOrg}>Retry</button>
          </div>
        </main>
      </>
    );
  }
  if (!session) return <Login onLogin={signIn} theme={theme} onTheme={toggleTheme} />;
  if (!ctx) {
    return (
      <>
        <Header theme={theme} onTheme={toggleTheme} />
        <main id="main-content" tabIndex={-1} className="page">
          <div className="empty"><h1>Your schedule</h1><p className="muted" role="status">Loading your schedule…</p></div>
        </main>
      </>
    );
  }

  const routes = ROUTES.filter((r) => !r.staffOnly || ctx.me.kind === "staff");
  const current = routes.some((r) => r.id === route) ? route : "schedule";
  return (
    <Ctx.Provider value={ctx}>
      <Header
        theme={theme}
        onTheme={toggleTheme}
        nav={
          <nav className="tabs" aria-label="Sections">
            {routes.map((r) => <a key={r.id} href={`#/${r.id}`} aria-current={r.id === current ? "page" : undefined}>{r.label}</a>)}
            <a href="#/demo">Two-phone demo</a>
            <a href="#/results">Results</a>
          </nav>
        }
        controls={
          <>
            <span className="who" aria-label={`Signed in as ${ctx.me.name}, ${ctx.me.kind}`}>
              {ctx.me.name} <span className="muted">({ctx.me.kind})</span>
            </span>
            <button className="btn small" type="button" onClick={signOut}>Sign out</button>
          </>
        }
      />
      <main id="main-content" tabIndex={-1} className="page withside">
        <div className="workspace-sync"><SyncBadge device={ctx.device} /></div>
        <div>
          {current === "schedule" && <Schedule />}
          {current === "mine" && <MyShifts />}
          {current === "swaps" && <Swaps />}
          {current === "availability" && <Availability />}
        </div>
        <Activity />
      </main>
    </Ctx.Provider>
  );
}
