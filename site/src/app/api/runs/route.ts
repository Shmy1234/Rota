import { apiViewer } from "@/server/request";
import { listRuns } from "@/server/runs/store";

export async function GET(request: Request) {
  if (!(await apiViewer(request))) return Response.json({ error: "sign_in" }, { status: 401 });
  const kind = new URL(request.url).searchParams.get("kind");
  return Response.json({ runs: await listRuns(kind === "schedule" || kind === "sync" ? kind : undefined) });
}
