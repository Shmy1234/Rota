import { z } from "zod";
import { answer } from "@/server/ai/copilot";
import { consume, dailyLimit } from "@/server/ai/limits";
import { env } from "@/server/env";
import { apiViewer, clientIp } from "@/server/request";
import { getRun } from "@/server/runs/store";

const Body = z.object({ question: z.string().trim().min(1).max(600), runId: z.string().max(80).optional() });

export async function POST(request: Request) {
  const viewer = await apiViewer(request);
  if (!viewer) return Response.json({ error: "sign_in", message: "Sign in or try the demo to ask questions." }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid", message: "Write a question of up to 600 characters." }, { status: 400 });
  const ip = await consume(`ip:${clientIp(request)}`, env.ipDailyLimit);
  const usage = await consume(viewer.isGuest ? "guest" : `user:${viewer.user.id}`, dailyLimit(viewer.isGuest));
  if (!usage.allowed || !ip.allowed) {
    return Response.json({ error: "cap", message: "You have used today's questions. The cap resets at midnight UTC, and every page still works without the copilot.", used: usage.used, limit: usage.limit }, { status: 429 });
  }
  const run = parsed.data.runId ? await getRun(parsed.data.runId) : undefined;
  const { stream, source } = answer(parsed.data.question, run);
  return new Response(stream, {
    headers: { "content-type": "text/plain; charset=utf-8", "x-ai-source": source, "x-ai-used": String(usage.used), "x-ai-limit": String(usage.limit) },
  });
}
