import { auth } from "@/server/auth";
import { ensureGuest, guestPassword } from "@/server/auth/guest";
import { GUEST_EMAIL } from "@/server/env";

export async function POST() {
  await ensureGuest();
  const result = await auth.api.signInEmail({ body: { email: GUEST_EMAIL, password: guestPassword() } });
  return Response.json({ token: result.token, user: { name: result.user.name, email: result.user.email } });
}
