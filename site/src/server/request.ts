import { auth } from "./auth";
import { GUEST_EMAIL } from "./env";

export function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
}

export async function apiViewer(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return undefined;
  return { user: session.user, isGuest: session.user.email === GUEST_EMAIL };
}
