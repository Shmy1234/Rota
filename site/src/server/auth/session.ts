import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { GUEST_EMAIL } from "../env";
import { createWorkspace } from "../library/bootstrap";
import { auth } from ".";

export const currentSession = cache(async () => auth.api.getSession({ headers: await headers() }));

export const requireViewer = cache(async () => {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  const isGuest = session.user.email === GUEST_EMAIL;
  const workspace = await createWorkspace(session.user.id, isGuest);
  return { user: session.user, workspace, isGuest };
});

export type Viewer = Awaited<ReturnType<typeof requireViewer>>;
