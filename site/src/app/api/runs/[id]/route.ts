import { apiViewer } from "@/server/request";
import { getRun } from "@/server/runs/store";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await apiViewer(request))) return Response.json({ error: "sign_in" }, { status: 401 });
  const run = await getRun((await params).id);
  return run ? Response.json(run) : Response.json({ error: "not_found" }, { status: 404 });
}
