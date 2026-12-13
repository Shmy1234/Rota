import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "../db";

export const SAMPLE_RUNS = ["schedule-35h-daily", "schedule-30h-daily", "sync-race-2-phones-order-2"];
export const GUEST_RUNS = [
  "schedule-35h-daily", "schedule-30h-daily", "schedule-40h-split",
  "sync-race-2-phones-order-2", "sync-race-4-phones-order-1", "sync-swap-accept-first", "sync-back-to-back",
];

export async function workspaceFor(userId: string) {
  const [found] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.userId, userId));
  return found;
}

async function fillWorkspace(workspaceId: string, runIds: string[], folderName: string) {
  const runs = await db.select({ id: schema.runs.id, title: schema.runs.title }).from(schema.runs);
  const titles = new Map(runs.map((run) => [run.id, run.title]));
  const folderId = randomUUID();
  await db.insert(schema.folders).values({ id: folderId, workspaceId, name: folderName });
  const rows = runIds.filter((id) => titles.has(id)).map((runId) => ({
    id: randomUUID(), workspaceId, folderId, runId, name: titles.get(runId)!,
  }));
  if (rows.length > 0) await db.insert(schema.items).values(rows);
  return rows.length;
}

export async function createWorkspace(userId: string, isGuest: boolean) {
  const existing = await workspaceFor(userId);
  if (existing) return existing;
  const id = randomUUID();
  await db.insert(schema.workspaces).values({ id, userId, isGuest }).onConflictDoNothing();
  const created = await workspaceFor(userId);
  if (created.id === id) await fillWorkspace(id, isGuest ? GUEST_RUNS : SAMPLE_RUNS, "Getting started");
  return created;
}

export async function resetGuestWorkspace(workspaceId: string) {
  await db.delete(schema.items).where(eq(schema.items.workspaceId, workspaceId));
  await db.delete(schema.folders).where(eq(schema.folders.workspaceId, workspaceId));
  const count = await fillWorkspace(workspaceId, GUEST_RUNS, "Getting started");
  await db.insert(schema.guestResets).values({ items: count });
  return count;
}
