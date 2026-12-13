import { asc, eq } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "../db";
import type { Run, RunSummary, ScheduleRun, SyncRun } from "./types";

export const listRuns = cache(async (kind?: Run["kind"]): Promise<RunSummary[]> => {
  const query = db.select({ id: schema.runs.id, kind: schema.runs.kind, title: schema.runs.title, settings: schema.runs.settings })
    .from(schema.runs);
  const rows = await (kind ? query.where(eq(schema.runs.kind, kind)) : query).orderBy(asc(schema.runs.id));
  return rows as RunSummary[];
});

export const getRun = cache(async (id: string): Promise<Run | undefined> => {
  const [row] = await db.select({ data: schema.runs.data }).from(schema.runs).where(eq(schema.runs.id, id));
  return row?.data as Run | undefined;
});

export async function getSchedule(id: string) {
  const run = await getRun(id);
  return run?.kind === "schedule" ? (run as ScheduleRun) : undefined;
}

export async function getSync(id: string) {
  const run = await getRun(id);
  return run?.kind === "sync" ? (run as SyncRun) : undefined;
}
