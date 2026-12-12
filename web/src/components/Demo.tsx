import { useCallback, useEffect, useRef, useState } from "react";
import { advance, openScene, PHONES, verdict } from "../demoScene";
import type { Frame, PhoneId, Scene } from "../demoScene";
import { dayLabel, instantMs, nameOf, timeRange } from "../format";
import { Phone } from "./Phone";
import { useDemoPlayback } from "./useDemoPlayback";

const descriptions: Record<Frame, [string, string]> = {
  ready: ["Open shift", "Both phones have synced the same open shift."],
  offline: ["Offline", "Both phones keep their latest schedule while disconnected from the server."],
  pending: ["Claims queued", "Both phones have a pending claim. The confirmed slot is still open."],
  firstVerdict: ["First server verdict", "The first phone has pulled the server's decision. The other phone is still offline."],
  resolved: ["Reconciled", "Both phones have the same schedule."],
};

export function Demo() {
  const [scene, setScene] = useState<Scene>();
  const [frame, setFrame] = useState<Frame>("ready");
  const [phones, setPhones] = useState<ReturnType<typeof verdict>[]>([]);
  const [first, setFirst] = useState<PhoneId>("p03");
  const [selectedPhone, setSelectedPhone] = useState<PhoneId>(PHONES[0]);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stepInFlight = useRef(false);
  const setup = useRef<AbortController>(undefined);
  const sceneRef = useRef<HTMLDivElement>(null);
  const complete = frame === "resolved";

  const reset = useCallback(async () => {
    setup.current?.abort();
    const request = new AbortController();
    setup.current = request;
    setPlaying(false);
    setError("");
    setScene(undefined);
    setFrame("ready");
    try {
      const built = await openScene(request.signal);
      if (!request.signal.aborted) {
        setPhones(PHONES.map((id) => verdict(built, id, "ready", "p03")));
        setScene(built);
      }
    } catch {
      if (!request.signal.aborted) setError("Cannot set up the demo. Start Rota with npm run demo, then select Reset.");
    }
  }, []);

  useEffect(() => {
    void reset();
    return () => setup.current?.abort();
  }, [reset]);

  const step = useCallback(async () => {
    if (!scene || complete || stepInFlight.current) return;
    stepInFlight.current = true;
    setBusy(true);
    setError("");
    const request = setup.current;
    try {
      const next = await advance(scene, frame, first);
      if (request?.signal.aborted) return;
      setPhones(PHONES.map((id) => verdict(scene, id, next, first)));
      setFrame(next);
      if (next === "resolved") setPlaying(false);
    } catch {
      if (!request?.signal.aborted) {
        setPlaying(false);
        setError("Sync was interrupted. Select Step to retry this stage.");
      }
    } finally {
      stepInFlight.current = false;
      if (!request?.signal.aborted) setBusy(false);
    }
  }, [complete, first, frame, scene]);

  const { visible, reduced } = useDemoPlayback(sceneRef, playing && !busy && !complete, step);
  useEffect(() => {
    if (reduced) setPlaying(false);
  }, [reduced]);

  const [title, description] = descriptions[frame];
  const stages = Object.keys(descriptions) as Frame[];
  const canPlay = Boolean(scene) && !complete && !reduced && !busy;
  return (
    <section aria-labelledby="demo-title">
      <div className="demo-heading">
      <p className="eyebrow">Conflict resolution demo</p>
      <h1 id="demo-title">Two phones, one last slot</h1>
      <p className="lede">Cal and Dee claim the same shift while offline, then reconnect in the order you choose.</p>
        <p className="demo-provenance">Actual trace · simulated offline connection</p>
      </div>
      <div className="demo-layout">
        <div className="demo-replay">
      <div className="demo-controls" role="group" aria-label="Replay controls">
        <button className="btn primary" type="button" aria-disabled={!playing && !canPlay}
          onClick={() => { if (playing || canPlay) setPlaying(!playing); }}>{playing ? "Pause" : "Play"}</button>
        <button className="btn" type="button" aria-disabled={!scene || busy || playing || complete}
          onClick={() => { if (!playing) void step(); }}>Step</button>
        <button className="btn" type="button" aria-disabled={busy}
          onClick={() => { if (!stepInFlight.current) void reset(); }}>Reset</button>
        <label className="demo-order">Reconnect first
          <select value={first} disabled={busy || playing || frame === "firstVerdict" || complete}
            onChange={(event) => setFirst(event.target.value as PhoneId)}>
            {PHONES.map((id) => <option key={id} value={id}>{scene ? nameOf(scene.org, id) : id === "p03" ? "Cal" : "Dee"}</option>)}
          </select>
        </label>
      </div>
      {reduced && <p className="hint">Reduced motion is on. Use Step to change the frame.</p>}
      {error && <p className="banner bad" role="alert">{error}</p>}
      <p className="demo-stage" role="status" aria-atomic="true">
        <strong>{title}</strong><span>{description}</span>
      </p>
      <ol className="replay-stages" aria-label="Replay stages">
        {stages.map((stage) => (
          <li key={stage} aria-current={frame === stage ? "step" : undefined}>{descriptions[stage][0]}</li>
        ))}
      </ol>
        </div>
        <div className="demo-scene" ref={sceneRef} data-motion={visible && !reduced}>
          {!scene && !error && <p className="muted" role="status">Setting up the demo shift…</p>}
          {scene && <>
            <div className="phone-switch" role="group" aria-label="Choose a phone">
              {PHONES.map((id) => <button type="button" key={id} className="btn"
                aria-pressed={id === selectedPhone} onClick={() => setSelectedPhone(id)}>{nameOf(scene.org, id)}</button>)}
            </div>
            <div className="phones" data-selected={selectedPhone}>
              {PHONES.map((id, index) => (
                <Phone key={id} name={nameOf(scene.org, id)} id={id} result={phones[index]}
                  shiftRole={scene.shift.role}
                  shiftTime={`${dayLabel(instantMs(scene.shift.start))} · ${timeRange(scene.shift)} UTC`} />
              ))}
            </div>
          </>}
        </div>
      </div>
    </section>
  );
}
