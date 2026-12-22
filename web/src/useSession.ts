import { useEffect, useState } from "react";
import { ApiError, revoke, rotate } from "./api";
import type { Session } from "./types";

const key = "rota:session";
const generation = "rota:login-generation";
type State = { session?: Session; blocked?: boolean };

function read(): State {
  let raw;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return { blocked: true };
  }
  if (!raw) return {};
  try {
    const session = JSON.parse(raw) as Session;
    return session && (session.refreshToken || Date.parse(session.expiresAt) > Date.now()) ? { session } : {};
  } catch {
    return {};
  }
}

export function useSession() {
  const [state, setState] = useState(read);
  const { session } = state;
  const reload = () => setState(read());
  const blocked = () => setState({ blocked: true });

  const save = (next: Session) => {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setState({ session: next });
    } catch {
      blocked();
    }
  };

  const signIn = async (authenticate: () => Promise<Session>) => {
    let before;
    try {
      before = localStorage.getItem(generation);
    } catch {
      return blocked();
    }
    const next = await authenticate();
    const commit = () => {
      if (localStorage.getItem(generation) !== before || read().session) return reload();
      localStorage.setItem(generation, crypto.randomUUID());
      save(next);
    };
    try {
      if (navigator.locks) await navigator.locks.request(key, commit);
      else commit();
    } catch {
      blocked();
    }
  };

  const signOut = () => {
    const current = read();
    if (current.blocked || current.session?.token !== session?.token ||
        current.session?.refreshToken !== session?.refreshToken) return setState(current);
    try {
      localStorage.removeItem(key);
    } catch {
      return blocked();
    }
    if (session?.refreshToken) void revoke(session.refreshToken).catch(() => {});
    setState({});
    location.hash = "#/schedule";
  };

  useEffect(() => {
    if (!session?.refreshToken) return;
    const current = session.refreshToken;
    let closed = false;
    const renew = async () => {
      if (closed) return;
      if (read().session?.refreshToken !== current) return reload();
      try {
        const next = await rotate(current);
        if (!closed && read().session?.refreshToken === current) save(next);
      } catch (error) {
        if (closed) return;
        if (error instanceof ApiError && error.status === 401) signOut();
        else timer = window.setTimeout(attempt, 30000);
      }
    };
    const attempt = () => navigator.locks ? navigator.locks.request("rota:renew", renew) : renew();
    let timer = window.setTimeout(attempt, Math.max(0, Date.parse(session.expiresAt) - Date.now() - 60000));
    return () => { closed = true; window.clearTimeout(timer); };
  }, [session]);

  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === key || event.key === null) reload();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  return { ...state, signIn, signOut, reload };
}
