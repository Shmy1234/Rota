import { notFound } from "next/navigation";
import { requireViewer } from "@/server/auth/session";
import { allFolders, breadcrumbs, itemsIn, recentItems } from "@/server/library/queries";
import { Library } from "./Library";
import { RecentStrip } from "./RecentStrip";

export async function LibraryPage({ folderId }: { folderId: string | null }) {
  const viewer = await requireViewer();
  const [folders, items, recent] = await Promise.all([allFolders(viewer.workspace.id), itemsIn(viewer.workspace.id, folderId), recentItems(viewer.workspace.id)]);
  if (folderId && !folders.some((f) => f.id === folderId)) notFound();
  const crumbs = breadcrumbs(folders, folderId);
  return (
    <>
      <h1 className="font-display text-3xl">{crumbs.at(-1)?.name ?? "Library"}</h1>
      <p className="mb-6 mt-1 text-ink-2">{viewer.isGuest ? "The demo library is read-only. Sign up to keep your own copy of any run." : "Your saved runs and folders."}</p>
      {folderId ? null : <RecentStrip items={recent} />}
      <Library key={folderId ?? "root"} folders={folders} items={items} current={folderId} crumbs={crumbs} readOnly={viewer.isGuest} />
    </>
  );
}
