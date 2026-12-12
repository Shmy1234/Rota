import { httpTransport } from "@rota/sync";
import { StatusBar } from "expo-status-bar";
import { openDatabaseAsync } from "expo-sqlite";
import { useCallback, useEffect, useState } from "react";
import { SafeAreaView, Text } from "react-native";
import { openCompanion } from "./companion.js";
import { replicaStore } from "./replicaStore.js";
import { Schedule } from "./Schedule.js";
import { loadSession, saveSession, signIn } from "./session.js";
import { SignIn } from "./SignIn.js";
import { styles } from "./ui.js";

const clock = { now: () => Date.now() };
const randomId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

async function openFor(database, session) {
  const store = await replicaStore(database, session.baseUrl, session.personId);
  return openCompanion({ personId: session.personId, org: session.org, store, clock,
    newClientId: () => `${session.personId}-${randomId()}`, newId: randomId });
}

export default function App() {
  const [database, setDatabase] = useState(null);
  const [session, setSession] = useState(undefined);
  const [companion, setCompanion] = useState(null);
  const [view, setView] = useState(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    openDatabaseAsync("rota.db").then(async (db) => {
      setDatabase(db);
      const saved = await loadSession(db);
      setSession(saved ?? null);
      if (saved) setCompanion(await openFor(db, saved));
    });
  }, []);

  const act = useCallback(async (work) => {
    if (work) await work().catch((failure) => setStatus(failure.message));
    setView(companion.read());
    try {
      const result = await companion.sync(httpTransport({ baseUrl: session.baseUrl, token: session.token, fetch }));
      setStatus(result.confirmed.length ? `Confirmed: ${result.confirmed.length}` : "Up to date");
    } catch {
      setStatus(`Offline. ${companion.read().pending.length} change(s) wait on this phone.`);
    }
    setView(companion.read());
  }, [companion, session]);

  useEffect(() => { if (companion) act(null); }, [companion, act]);

  async function submit(form) {
    setBusy(true);
    setError("");
    try {
      const fresh = await signIn({ ...form, fetch });
      await saveSession(database, fresh);
      setSession(fresh);
      setCompanion(await openFor(database, fresh));
    } catch (failure) {
      setError(failure.message === "invalid_credentials" ? "Wrong username or password." : "Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="dark" />
      {session === undefined ? <Text style={styles.status}>Loading</Text> : null}
      {session === null ? <SignIn onSubmit={submit} error={error} busy={busy || !database} /> : null}
      {session && companion && view ? (
        <Schedule view={view} companion={companion} status={status} people={session.org.people}
          shifts={companion.shifts()} act={act} />
      ) : null}
    </SafeAreaView>
  );
}
