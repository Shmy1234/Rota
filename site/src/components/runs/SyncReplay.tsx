"use client";

import { useState } from "react";
import type { SyncRun } from "@/server/runs/types";
import { REASONS } from "@/server/runs/views";
import { Pill } from "../ui/Badge";

const TONE = { confirmed: "ok", accepted: "ok", rejected: "bad", pending: "wait" } as const;

function Phone({ phone }: { phone: SyncRun["frames"][number]["phones"][number] }) {
  return (
    <li className="flex w-52 shrink-0 flex-col rounded-[1.4rem] border-2 border-line-strong bg-surface p-3">
      <div className="mb-2 flex items-center justify-between text-sm">
        <span className="font-semibold">{phone.name}</span>
        <Pill tone={phone.online ? "ok" : "plain"}>{phone.online ? "Online" : "Offline"}</Pill>
      </div>
      <ul className="flex min-h-24 flex-col gap-1.5">
        {phone.ops.length === 0 ? <li className="text-xs text-ink-2">No queued actions</li> : phone.ops.map((op, i) => (
          <li key={i} className="rounded-md bg-surface-2 p-2 text-xs">
            <p className="font-medium">{op.label}</p>
            <p className="mt-1 flex flex-wrap items-center gap-1">
              <Pill tone={TONE[op.status]}>{op.status}</Pill>
              {op.seq ? <span className="font-mono text-ink-2">#{op.seq}</span> : null}
              {op.reason ? <span className="text-ink-2">{REASONS[op.reason] ?? op.reason}</span> : null}
            </p>
          </li>
        ))}
      </ul>
    </li>
  );
}

export function SyncReplay({ run }: { run: SyncRun }) {
  const [step, setStep] = useState(run.frames.length - 1);
  const frame = run.frames[step];
  return (
    <section aria-label="Replay" className="rounded-xl border border-line bg-surface-2/50 p-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} className="min-h-10 rounded-lg border border-line-strong px-3 text-sm disabled:opacity-40">Back</button>
        <button type="button" onClick={() => setStep((s) => Math.min(run.frames.length - 1, s + 1))} disabled={step === run.frames.length - 1} className="min-h-10 rounded-lg border border-line-strong px-3 text-sm disabled:opacity-40">Next</button>
        <label className="flex flex-1 items-center gap-3 text-sm">
          <span className="sr-only">Step</span>
          <input type="range" min={0} max={run.frames.length - 1} value={step} onChange={(e) => setStep(Number(e.target.value))} className="flex-1 accent-[var(--color-accent)]" />
        </label>
        <span className="text-sm text-ink-2">Step {step + 1} of {run.frames.length}</span>
      </div>
      <p aria-live="polite" className="mb-1 font-medium">{frame.label}</p>
      <p className="mb-4 text-sm text-ink-2">Server ledger head: <span className="font-mono">#{frame.ledgerHead}</span></p>
      <ol className="flex gap-3 overflow-x-auto pb-2">{frame.phones.map((p) => <Phone key={p.personId} phone={p} />)}</ol>
    </section>
  );
}
