import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db, schema } from "../db";

export type LibraryItem = {
  id: string; name: string; runId: string; kind: string; folderId: string | null; starred: boolean; updatedAt: string; openedAt: string | null;
};
export type LibraryFolder = { id: string; name: string; parentId: string | null };

const itemColumns = {
  id: schema.items.id, name: schema.items.name, runId: schema.items.runId, kind: schema.runs.kind,
  folderId: schema.items.folderId, starred: schema.items.starred, updatedAt: schema.items.updatedAt, openedAt: schema.items.openedAt,
};

function toItem(row: { updatedAt: Date; openedAt: Date | null } & Omit<LibraryItem, "updatedAt" | "openedAt">): LibraryItem {
  return { ...row, updatedAt: row.updatedAt.toISOString(), openedAt: row.openedAt?.toISOString() ?? null };
}

export async function allFolders(workspaceId: string): Promise<LibraryFolder[]> {
  return db.select({ id: schema.folders.id, name: schema.folders.name, parentId: schema.folders.parentId })
    .from(schema.folders).where(eq(schema.folders.workspaceId, workspaceId)).orderBy(schema.folders.name);
}

export async function itemsIn(workspaceId: string, folderId: string | null) {
  const rows = await db.select(itemColumns).from(schema.items).innerJoin(schema.runs, eq(schema.items.runId, schema.runs.id))
    .where(and(eq(schema.items.workspaceId, workspaceId), isNull(schema.items.deletedAt),
      folderId ? eq(schema.items.folderId, folderId) : isNull(schema.items.folderId)))
    .orderBy(schema.items.name);
  return rows.map(toItem);
}

export async function recentItems(workspaceId: string, limit = 6) {
  const rows = await db.select(itemColumns).from(schema.items).innerJoin(schema.runs, eq(schema.items.runId, schema.runs.id))
    .where(and(eq(schema.items.workspaceId, workspaceId), isNull(schema.items.deletedAt), isNotNull(schema.items.openedAt)))
    .orderBy(desc(schema.items.openedAt)).limit(limit);
  return rows.map(toItem);
}

export async function workspaceItems(workspaceId: string) {
  const rows = await db.select(itemColumns).from(schema.items).innerJoin(schema.runs, eq(schema.items.runId, schema.runs.id))
    .where(and(eq(schema.items.workspaceId, workspaceId), isNull(schema.items.deletedAt))).orderBy(desc(schema.items.updatedAt));
  return rows.map(toItem);
}

export async function itemsByIds(workspaceId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db.select({ id: schema.items.id }).from(schema.items)
    .where(and(eq(schema.items.workspaceId, workspaceId), inArray(schema.items.id, ids)));
}

export function breadcrumbs(folders: LibraryFolder[], folderId: string | null) {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const trail: LibraryFolder[] = [];
  for (let current = folderId ? byId.get(folderId) : undefined; current; current = current.parentId ? byId.get(current.parentId) : undefined) {
    trail.unshift(current);
    if (trail.length > 20) break;
  }
  return trail;
}

export function descendants(folders: LibraryFolder[], rootId: string) {
  const out = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) if (f.parentId && out.has(f.parentId) && !out.has(f.id)) { out.add(f.id); grew = true; }
  }
  return out;
}
