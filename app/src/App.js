import { httpTransport } from "@rota/sync";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";
import { openDatabaseAsync } from "expo-sqlite";
import { useCallback, useEffect, useRef, useState } from "react";
import { SafeAreaView, Text, useColorScheme } from "react-native";
import { openCompanion } from "./companion.js";
import { replicaStore } from "./replicaStore.js";
import { Schedule } from "./Schedule.js";
import { isExpired, renew, loadSession, saveSession, signIn, signInWithSite } from "./session.js";
import { SignIn } from "./SignIn.js";
import { syncNow } from "./syncNow.js";
import { styles, usePalette } from "./ui.js";

const clock = { now: () => Date.now() };
const randomId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const SIGN_IN_ERRORS = { invalid_credentials: "Wrong username or password.", too_many_attempts: "Too many attempts. Try later." };

async function openFor(database, session) {
  const store = await replicaStore(database, session.baseUrl, session.personId);
  return openCompanion({ personId: session.personId, org: session.org, store, clock,
    newClientId: () => `${session.personId}-${randomId()}`, newId: randomId });
}

export default function App() {
  const palette = usePalette();
  const scheme = useColorScheme();
  const [database, setDatabase] = useState(null);
  const [session, setSession] = useState(undefined);
  const [companion, setCompanion] = useState(null);
  const [view, setView] = useState(null);
  const [status, setStatus] = useState("");
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    openDatabaseAsync("rota.db").then(async (db) => {
      setDatabase(db);
      const saved = await loadSession(db, SecureStore);
      setSession(saved ?? null);
      if (saved) setCompanion(await openFor(db, saved));
    });
  }, []);

  const refreshing = useRef(null);
  const act = useCallback(async (work) => {
    if (work) await work().catch((failure) => setStatus(failure.message));
    setView(companion.read());
    if (session.refreshToken && isExpired(session, clock.now())) {
      refreshing.current ??= renew(session, fetch, database, SecureStore).finally(() => { refreshing.current = null; });
      try {
        setSession(await refreshing.current);
        return;
      } catch (failure) {
        if (failure.message !== "invalid_refresh") {
          setStatus("Offline. Changes stay on this phone until you reconnect.");
          return;
        }
      }
    }
    const result = await syncNow({ companion, session, nowMs: clock.now(),
      transportFor: (token) => httpTransport({ baseUrl: session.baseUrl, token, fetch }) });
    setStatus(result.status);
    setNeedsSignIn(result.needsSignIn);
    setView(companion.read());
  }, [companion, database, session]);

  useEffect(() => { if (companion) act(null); }, [companion, act]);

  async function submit(form) {
    setBusy(true);
    setError("");
    try {
      const fresh = form.username.includes("@")
        ? await signInWithSite({ baseUrl: form.baseUrl, email: form.username, password: form.password, fetch })
        : await signIn({ ...form, fetch });
      if (session && fresh.personId !== session.personId) throw new Error("other_person");
      await saveSession(database, SecureStore, fresh);
      setSession(fresh);
      setNeedsSignIn(false);
      setCompanion(await openFor(database, fresh));
    } catch (failure) {
      setError(failure.message === "other_person" ? "Sign in as the same person to keep this phone's changes."
        : SIGN_IN_ERRORS[failure.message] ?? "Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  const signInForm = <SignIn onSubmit={submit} error={error} busy={busy || !database} baseUrl={session?.baseUrl} />;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: palette.paper }]}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      {session === undefined ? <Text style={[styles.status, { color: palette.ink }]}>Loading</Text> : null}
      {session === null ? signInForm : null}
      {session && needsSignIn ? signInForm : null}
      {session && companion && view ? (
        <Schedule view={view} companion={companion} status={status} people={session.org.people}
          shifts={companion.shifts()} act={act} />
      ) : null}
    </SafeAreaView>
  );
}
