import { AskChat } from "@/components/ai/AskChat";
import { listRuns } from "@/server/runs/store";

export const metadata = { title: "Ask AI" };

export default async function Ask({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const [{ run }, runs] = await Promise.all([searchParams, listRuns()]);
  return (
    <div className="flex h-[calc(100svh-9rem)] max-w-3xl flex-col">
      <h1 className="font-display text-3xl">Ask AI</h1>
      <p className="mb-6 mt-1 text-ink-2">Draft a fair rota for open slots or ask why a claim would be refused. Answers cite shifts you can open. Press Ctrl J for the side panel anywhere.</p>
      <AskChat runs={runs} initialRunId={runs.some((r) => r.id === run) ? run : undefined} />
    </div>
  );
}
