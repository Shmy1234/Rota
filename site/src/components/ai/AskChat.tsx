"use client";

import { useState } from "react";
import type { RunSummary } from "@/server/runs/types";
import { Arrow, Button } from "../ui/Button";
import { Answer } from "./Answer";

type Turn = { question: string; answer: string; runId?: string; runKind?: "schedule" | "sync"; source?: string; error?: boolean };
const SUGGESTIONS = ["Draft a fair rota for the open slots", "Why would claims be refused?", "Who got the last slot and why?"];

async function ask(question: string, runId: string, onText: (text: string) => void) {
  const response = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, runId: runId || undefined }) });
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => ({}));
    return { error: true, text: body.message ?? "The copilot is unavailable right now. Every page still works without it.", used: body.used };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    text += decoder.decode(chunk.value, { stream: true });
    onText(text);
  }
  return { error: false, text, source: response.headers.get("x-ai-source") ?? undefined, used: Number(response.headers.get("x-ai-used")) };
}

export function AskChat({ runs, initialRunId = "", compact = false, onUsage }: { runs: RunSummary[]; initialRunId?: string; compact?: boolean; onUsage?: (used: number) => void }) {
  const [runId, setRunId] = useState(initialRunId || runs[0]?.id || "");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async (question: string) => {
    if (!question.trim() || busy) return;
    setBusy(true);
    const runKind = runs.find((r) => r.id === runId)?.kind;
    setTurns((t) => [...t, { question, answer: "", runId, runKind }]);
    const update = (patch: Partial<Turn>) => setTurns((t) => t.map((turn, i) => (i === t.length - 1 ? { ...turn, ...patch } : turn)));
    const result = await ask(question, runId, (answer) => update({ answer }));
    update({ answer: result.text, error: result.error, source: result.source });
    if (result.used) onUsage?.(result.used);
    setBusy(false);
  };
  return (
    <div className="flex h-full flex-col gap-4">
      <label className="text-sm font-medium">Run
        <select value={runId} onChange={(e) => setRunId(e.target.value)} className="mt-1 block min-h-11 w-full rounded-lg border border-line-strong bg-surface px-2">
          {runs.map((run) => <option key={run.id} value={run.id}>{run.title}</option>)}
        </select>
      </label>
      <ol className="flex flex-1 flex-col gap-5 overflow-y-auto" aria-live="polite">
        {turns.length === 0 ? (
          <li className="text-sm text-ink-2">Ask about the selected run. Answers cite shifts and ledger entries so you can check them.</li>
        ) : turns.map((turn, index) => (
          <li key={index} className="flex flex-col gap-2">
            <p className="self-end rounded-lg bg-surface-2 px-3 py-2 text-sm">{turn.question}</p>
            <div className={`rounded-lg border px-3 py-2 text-sm ${turn.error ? "border-wait bg-wait-soft" : "border-line"}`}>
              {turn.answer ? <Answer text={turn.answer} runId={turn.runId} runKind={turn.runKind} /> : <span className="skeleton block h-4 w-2/3 rounded" aria-label="Thinking" />}
              {turn.source === "stub" ? <p className="mt-2 text-xs text-ink-2">Answered by the built-in rule because no model is configured.</p> : null}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.slice(0, compact ? 2 : 3).map((s) => (
          <button key={s} type="button" onClick={() => submit(s)} disabled={busy} className="min-h-9 rounded-full border border-line-strong px-3 text-xs hover:bg-surface-2">{s}</button>
        ))}
      </div>
      <form action={(form) => submit(String(form.get("q")))} className="flex gap-2">
        <label className="sr-only" htmlFor={compact ? "ask-panel-q" : "ask-q"}>Question</label>
        <input id={compact ? "ask-panel-q" : "ask-q"} name="q" maxLength={600} placeholder="Ask about this run" autoComplete="off"
          className="min-h-11 flex-1 rounded-lg border border-line-strong bg-surface px-3" />
        <Button type="submit" variant="primary" disabled={busy} icon={<Arrow />}>Ask</Button>
      </form>
    </div>
  );
}
