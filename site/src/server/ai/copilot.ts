import OpenAI from "openai";
import { env } from "../env";
import type { Run } from "../runs/types";
import { contextFor, stubAnswer, SYSTEM_PROMPT } from "./context";

const encoder = new TextEncoder();
const TOKEN = /\[(shift|seq):([A-Za-z0-9_-]+)\]/g;

export function sanitizeCitations(text: string, run: Run) {
  const validShifts = new Set(run.kind === "schedule" ? run.shifts.map((s) => s.shiftId) : run.shiftIds);
  const validSeqs = new Set(run.kind === "sync" ? run.ledger.map((e) => String(e.seq)) : []);
  return text.replace(TOKEN, (full, kind: string, id: string) => {
    if (kind === "shift" && validShifts.has(id)) return full;
    if (kind === "seq" && validSeqs.has(id)) return full;
    return id;
  });
}

function streamText(text: string) {
  const words = text.split(/(?<=\s)/);
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      for (let i = 0; i < words.length; i += 6) controller.enqueue(encoder.encode(words.slice(i, i + 6).join("")));
      controller.close();
    },
  });
}

function streamOpenAI(question: string, run: Run) {
  const client = new OpenAI({ apiKey: env.openaiKey });
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const completion = await client.chat.completions.create({
          model: env.openaiModel, max_completion_tokens: 320,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: `Run data:\n${contextFor(run)}\n\nQuestion: ${question}` },
          ],
        });
        const content = completion.choices[0]?.message?.content?.trim();
        const safe = content ? sanitizeCitations(content, run) : stubAnswer(run);
        const words = safe.split(/(?<=\s)/);
        for (let i = 0; i < words.length; i += 6) controller.enqueue(encoder.encode(words.slice(i, i + 6).join("")));
      } catch {
        controller.enqueue(encoder.encode("\n\nThe model did not answer this time. Here is the answer from the run data instead:\n\n" + stubAnswer(run)));
      }
      controller.close();
    },
  });
}

export function answer(question: string, run: Run | undefined) {
  if (!env.openaiKey || !run) return { stream: streamText(stubAnswer(run)), source: "stub" as const };
  return { stream: streamOpenAI(question, run), source: "model" as const };
}
