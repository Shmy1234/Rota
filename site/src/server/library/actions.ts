"use server";

import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireViewer } from "../auth/session";
import { db, schema } from "../db";
import { allFolders, descendants } from "./queries";

type Result = { ok: true; id?: string } | { ok: false; message: string };
const Name = z.string().trim().min(1).max(80);
const Ids = z.array(z.string().max(64)).max(200);

async function editor() {
  const viewer = await requireViewer();
  return viewer.isGuest ? undefined : viewer;
}

const READ_ONLY: Result = { ok: false, message: "The demo workspace is read-only. Duplicate the item to your own workspace to change it." };

function done(id?: string): Result {
  revalidatePath("/app", "layout");
  return { ok: true, id };
}

async function ownsFolder(workspaceId: string, folderId: string | null) {
  if (!folderId) return true;
  const [row] = await db.select({ id: schema.folders.id }).from(schema.folders)
    .where(and(eq(schema.folders.id, folderId), eq(schema.folders.workspaceId, workspaceId)));
  return Boolean(row);
}

export async function createFolder(name: string, parentId: string | null): Promise<Result> {
  const viewer = await editor();
  if (!viewer) return READ_ONLY;
  const parsed = Name.safeParse(name);
  if (!parsed.success || !(await ownsFolder(viewer.workspace.id, parentId))) return { ok: false, message: "Give the folder a name." };
  const id = randomUUID();
  await db.insert(schema.folders).values({ id, workspaceId: viewer.workspace.id, parentId, name: parsed.data });
  return done(id);
}

export async function rename(kind: "item" | "folder", id: string, name: string): Promise<Result> {
  const viewer = await editor();
  if (!viewer) return READ_ONLY;
  const parsed = Name.safeParse(name);
  if (!parsed.success) return { ok: false, message: "Names need 1 to 80 characters." };
  if (kind === "folder") {
    await db.update(schema.folders).set({ name: parsed.data })
      .where(and(eq(schema.folders.id, id), eq(schema.folders.workspaceId, viewer.workspace.id)));
  } else {
    await db.update(schema.items).set({ name: parsed.data, updatedAt: new Date() })
      .where(and(eq(schema.items.id, id), eq(schema.items.workspaceId, viewer.workspace.id)));
  }
  return done();
}

export async function moveEntries(itemIds: string[], folderIds: string[], target: string | null): Promise<Result> {
  const viewer = await editor();
  if (!viewer) return READ_ONLY;
  const items = Ids.parse(itemIds);
  const folders = Ids.parse(folderIds);
  if (!(await ownsFolder(viewer.workspace.id, target))) return { ok: false, message: "That folder no longer exists." };
  const tree = await allFolders(viewer.workspace.id);
  if (target && folders.some((id) => descendants(tree, id).has(target))) return { ok: false, message: "A folder cannot move inside itself." };
  if (items.length > 0) {
    await db.update(schema.items).set({ folderId: target, updatedAt: new Date() })
      .where(and(inArray(schema.items.id, items), eq(schema.items.workspaceId, viewer.workspace.id)));
  }
  if (folders.length > 0) {
    await db.update(schema.folders).set({ parentId: target })
      .where(and(inArray(schema.folders.id, folders), eq(schema.folders.workspaceId, viewer.workspace.id)));
  }
  return done();
}

export async function setStar(id: string, starred: boolean): Promise<Result> {
  const viewer = await editor();
  if (!viewer) return READ_ONLY;
  await db.update(schema.items).set({ starred })
    .where(and(eq(schema.items.id, id), eq(schema.items.workspaceId, viewer.workspace.id)));
  return done();
}

export async function trashItems(ids: string[], trashed: boolean): Promise<Result> {
  const viewer = await editor();
  if (!viewer) return READ_ONLY;
  await db.update(schema.items).set({ deletedAt: trashed ? new Date() : null })
    .where(and(inArray(schema.items.id, Ids.parse(ids)), eq(schema.items.workspaceId, viewer.workspace.id)));
  return done();
}

export async function saveRun(runId: string, name: string): Promise<Result> {
  const viewer = await editor();
  if (!viewer) return READ_ONLY;
  const [run] = await db.select({ id: schema.runs.id }).from(schema.runs).where(eq(schema.runs.id, runId));
  if (!run) return { ok: false, message: "That run is not in the library." };
  const id = randomUUID();
  await db.insert(schema.items).values({ id, workspaceId: viewer.workspace.id, runId, name: Name.parse(name), openedAt: new Date() });
  return done(id);
}

export async function markOpened(runId: string) {
  const viewer = await requireViewer();
  await db.update(schema.items).set({ openedAt: new Date() })
    .where(and(eq(schema.items.runId, runId), eq(schema.items.workspaceId, viewer.workspace.id)));
}
