import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useSession } from "./useSession";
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
import { useDevice } from "./useDevice";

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

const unsubscribed = () => () => undefined;

export function App() {
  const route = useRoute();
  const { session, signIn, signOut, blocked, reload } = useSession();
  const { device, failed, retry, orphan } = useDevice(session);
  const org = useSyncExternalStore(device?.subscribe ?? unsubscribed, () => device?.org);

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
  if (!blocked && !session) return <Login onLogin={signIn} />;
  if (blocked || failed) {
    return (
      <>
        <Header />
        <main id="main-content" tabIndex={-1} className="page">
          <div className="empty">
            <h1>Cannot open your schedule</h1>
            <p className="banner bad" role="alert">
              {blocked ? "Allow site storage in your browser, then retry. Do not clear saved site data."
                : orphan ? "The client mapping for this account is missing. Restore it from a backup before retrying. Keep the saved site data."
                : "Check your connection, server and site storage, then retry. You can sign out without clearing saved changes."}
            </p>
            <button className="btn" type="button" onClick={blocked ? reload : retry}>Retry</button>
            {!blocked && <button className="btn" type="button" onClick={signOut}>Sign out</button>}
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
