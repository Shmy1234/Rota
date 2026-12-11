import { useCallback, useEffect, useRef, useState } from "react";
import { fetchOrg, login } from "../api";
import { Device } from "../device";
import { DAY_MS, dateOf, mondayOf, nameOf, newId, reasonText } from "../format";
import { demoAccounts } from "../fixtureAccounts";
import type { Org } from "../types";
import { Phone } from "./Phone";

type Rig = { org: Org; manager: Device; cal: Device; dee: Device; shiftId: string };
const account = (id: string) => demoAccounts.find((a) => a.id === id)!;

function closeRig(rig: Rig | undefined): void {
  if (!rig) return;
  rig.manager.close();
  rig.cal.close();
  rig.dee.close();
}

async function openDevice(personId: string, org: Org): Promise<Device> {
  const { username, password } = account(personId);
  const session = await login(username, password);
  return Device.open({ token: session.token, personId, org, clientId: newId(`demo-${personId}`), autoSyncMs: 60_000 });
}

async function buildRig(): Promise<Rig> {
  const org = await fetchOrg();
  const [manager, cal, dee] = await Promise.all([openDevice("m01", org), openDevice("p03", org), openDevice("p04", org)]);
  const day = mondayOf(Date.now()) + (21 + Math.floor(Math.random() * 14)) * DAY_MS;
  const shiftId = newId("demo-close");
  const date = dateOf(day);
  const payload = { shiftId, role: "barista", start: `${date}T19:00:00Z`, end: `${date}T22:00:00Z`, capacity: 1, undesirable: true };
  await manager.submit({ type: "create_shift", payload });
  await manager.sync();
  await Promise.all([cal.sync(), dee.sync()]);
  return { org, manager, cal, dee, shiftId };
}

export function Demo() {
  const [rig, setRig] = useState<Rig | undefined>();
  const [error, setError] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState(0);
  const rigRef = useRef<Rig | undefined>(undefined);
  const say = useCallback((line: string) => setLog((lines) => [...lines, line]), []);

  const start = useCallback(async () => {
    setError("");
    setRig(undefined);
    setLog([]);
    setPhase(0);
    try {
      closeRig(rigRef.current);
      rigRef.current = undefined;
      const built = await buildRig();
      rigRef.current = built;
      setRig(built);
      say("A new last-slot barista shift exists. Both phones have synced and show it as open.");
    } catch {
      setError("Cannot reach the Rota server. Start it with npm run demo, then try again.");
    }
  }, [say]);

  useEffect(() => {
    void start();
    return () => {
      closeRig(rigRef.current);
      rigRef.current = undefined;
    };
  }, [start]);

  if (error) {
    return (
      <div className="empty">
        <h1>Demo unavailable</h1>
        <p className="banner bad" role="alert">{error}</p>
        <button className="btn" type="button" onClick={() => void start()}>Try again</button>
      </div>
    );
  }
  if (!rig) return <p className="muted" role="status" aria-live="polite">Setting up three devices and a fresh shift…</p>;

  const { org, cal, dee, manager, shiftId } = rig;
  const run = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } finally { setBusy(false); } };
  const goOffline = () => run(async () => {
    cal.setOnline(false);
    dee.setOnline(false);
    say("Both phones lose signal. Everyone can still read and edit locally.");
    setPhase(1);
  });
  const claimBoth = () => run(async () => {
    await cal.submit({ type: "claim_shift", payload: { shiftId, personId: "p03" } });
    await dee.submit({ type: "claim_shift", payload: { shiftId, personId: "p04" } });
    say("Cal and Dee both claim the only slot. Each sees it as pending, not confirmed, because the server has not checked it.");
    setPhase(2);
  });
  const reconnect = (first: Device, second: Device) => run(async () => {
    for (const device of [first, second]) {
      device.setOnline(true);
      await device.sync();
      const status = device.status(1);
      const name = nameOf(org, device.personId);
      say(
        status.status === "confirmed"
          ? `${name} reconnects: the server confirms the claim (ledger position ${status.seq}).`
          : `${name} reconnects: the server rejects the claim. ${reasonText(status.reason ?? "")}`,
      );
    }
    await Promise.all([first.sync(), manager.sync()]);
    say("Exactly one assignment exists on the server. Both phones now show the same schedule.");
    setPhase(3);
  });

  return (
    <section aria-labelledby="demo-title">
      <p className="eyebrow">Conflict resolution demo</p>
      <h1 id="demo-title">Two phones, one last slot</h1>
      <p className="lede">Cal and Dee both claim the same single-person shift while offline. Watch the server decide.</p>
      <ol className="steps" aria-label="Conflict demo steps" aria-busy={busy}>
        <li aria-current={phase === 0 ? "step" : undefined}>
          <button className={`btn ${phase === 0 ? "primary" : ""}`} type="button" disabled={busy || phase !== 0} onClick={() => void goOffline()}>
            1. Take both phones offline
          </button>
        </li>
        <li aria-current={phase === 1 ? "step" : undefined}>
          <button className={`btn ${phase === 1 ? "primary" : ""}`} type="button" disabled={busy || phase !== 1} onClick={() => void claimBoth()}>
            2. Both claim the shift
          </button>
        </li>
        <li className="row" aria-current={phase === 2 ? "step" : undefined}>
          <button className={`btn ${phase === 2 ? "primary" : ""}`} type="button" disabled={busy || phase !== 2} onClick={() => void reconnect(cal, dee)}>
            3. Reconnect Cal first
          </button>
          <button className={`btn ${phase === 2 ? "primary" : ""}`} type="button" disabled={busy || phase !== 2} onClick={() => void reconnect(dee, cal)}>
            3. Reconnect Dee first
          </button>
        </li>
        <li>
          <button className="btn" type="button" disabled={busy} onClick={() => void start()}>Reset with a new shift</button>
        </li>
      </ol>
      <div className="phones">
        <Phone device={cal} person={org.people.find((p) => p.id === "p03")!} org={org} shiftId={shiftId} />
        <Phone device={dee} person={org.people.find((p) => p.id === "p04")!} org={org} shiftId={shiftId} />
      </div>
      <section className="panel" aria-labelledby="demo-log-title" aria-live="polite">
        <h2 id="demo-log-title">What happened</h2>
        <ol className="log">{log.map((line, index) => <li key={index}>{line}</li>)}</ol>
      </section>
    </section>
  );
}
