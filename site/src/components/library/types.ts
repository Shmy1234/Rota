import type { LibraryFolder, LibraryItem } from "@/server/library/queries";

export type Entry = { type: "folder"; folder: LibraryFolder } | { type: "item"; item: LibraryItem };
export type Undo = { message: string; undo: () => Promise<unknown> };

export const entryId = (entry: Entry) => (entry.type === "folder" ? `f:${entry.folder.id}` : `i:${entry.item.id}`);
export const entryName = (entry: Entry) => (entry.type === "folder" ? entry.folder.name : entry.item.name);
export const itemHref = (item: LibraryItem) => `/app/${item.kind}/${item.runId}`;

export function splitIds(ids: Iterable<string>) {
  const items: string[] = [];
  const folders: string[] = [];
  for (const id of ids) (id.startsWith("f:") ? folders : items).push(id.slice(2));
  return { items, folders };
}
