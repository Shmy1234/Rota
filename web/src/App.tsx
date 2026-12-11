import { useEffect, useMemo, useState } from "react";
import { fetchOrg } from "./api";
import { Activity } from "./components/Activity";
import { Availability } from "./components/Availability";
import { Demo } from "./components/Demo";
import { Login } from "./components/Login";
import { Logo } from "./components/Logo";
import { MyShifts } from "./components/MyShifts";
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

function readSession(): Session | undefined {
  const raw = localStorage.getItem("rota:session");
  const session = raw ? (JSON.parse(raw) as Session) : undefined;
  return session && Date.parse(session.expiresAt) > Date.now() ? session : undefined;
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

function Header({ children, theme, onTheme }: { children?: React.ReactNode; theme: string; onTheme: () => void }) {
  return (
    <header className="topbar">
      <a className="brand" href="#/schedule"><Logo /><span>Rota</span></a>
      {children}
      <button className="btn small" onClick={onTheme} aria-label="Toggle light and dark theme">{theme === "dark" ? "Light" : "Dark"}</button>
    </header>
  );
}

export function App() {
  const route = useRoute();
  const [session, setSession] = useState(readSession);
  const [org, setOrg] = useState<Org | undefined>();
  const [orgError, setOrgError] = useState(false);
  const [device, setDevice] = useState<Device | undefined>();
  const [theme, setTheme] = useState(localStorage.getItem("rota:theme") ?? "dark");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("rota:theme", theme);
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

  if (route === "demo") {
    return (
      <>
        <Header theme={theme} onTheme={toggleTheme}><nav className="tabs"><a href="#/schedule">App</a><a href="#/demo" aria-current="page">Two-phone demo</a></nav></Header>
        <main className="page"><Demo /></main>
      </>
    );
  }
  if (orgError) {
    return <main className="page"><div className="empty"><h2>Cannot reach the server</h2><p className="banner bad" role="alert">Start the demo with npm run demo, then retry.</p><button className="btn" onClick={loadOrg}>Retry</button></div></main>;
  }
  if (!session) return <Login onLogin={signIn} />;
  if (!ctx) return <main className="page"><p className="muted" role="status">Loading your schedule…</p></main>;

  const routes = ROUTES.filter((r) => !r.staffOnly || ctx.me.kind === "staff");
  const current = routes.some((r) => r.id === route) ? route : "schedule";
  return (
    <Ctx.Provider value={ctx}>
      <Header theme={theme} onTheme={toggleTheme}>
        <nav className="tabs" aria-label="Sections">
          {routes.map((r) => <a key={r.id} href={`#/${r.id}`} aria-current={r.id === current ? "page" : undefined}>{r.label}</a>)}
          <a href="#/demo">Two-phone demo</a>
        </nav>
        <SyncBadge device={ctx.device} />
        <span className="who">{ctx.me.name} <span className="muted">({ctx.me.kind})</span></span>
        <button className="btn small" onClick={signOut}>Sign out</button>
      </Header>
      <main className="page withside">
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
