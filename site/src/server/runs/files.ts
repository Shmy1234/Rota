import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Run, ScheduleRun, SyncRun } from "./types";

const dir = join(process.cwd(), "data", "runs");

export function readRunFile<T extends Run>(id: string): T {
  return JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")) as T;
}

export const readSchedule = (id: string) => readRunFile<ScheduleRun>(id);
export const readSync = (id: string) => readRunFile<SyncRun>(id);
