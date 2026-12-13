import OpenAI from "openai";
import { env } from "../env";
import type { Run } from "../runs/types";
import { contextFor, stubAnswer, SYSTEM_PROMPT } from "./context";

const encoder = new TextEncoder();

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
          model: env.openaiModel, stream: true,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: `Run data:\n${contextFor(run)}\n\nQuestion: ${question}` },
          ],
        });
        for await (const chunk of completion) {
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) controller.enqueue(encoder.encode(delta));
        }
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
