import { eq } from "drizzle-orm";
import { ensureGuest } from "@/server/auth/guest";
import { db, schema } from "@/server/db";
import { env } from "@/server/env";
import { createWorkspace, resetGuestWorkspace } from "@/server/library/bootstrap";

export async function GET(request: Request) {
  if (!env.cronSecret || request.headers.get("authorization") !== `Bearer ${env.cronSecret}`) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const guestId = await ensureGuest();
  const workspace = await createWorkspace(guestId, true);
  const items = await resetGuestWorkspace(workspace.id);
  await db.delete(schema.aiUsage).where(eq(schema.aiUsage.subject, "guest"));
  return Response.json({ reset: true, items });
}
