import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { env, GUEST_EMAIL } from "../env";
import { auth } from ".";

export const guestPassword = () => createHmac("sha256", env.authSecret).update("rota-guest").digest("hex").slice(0, 32);

export async function ensureGuest() {
  const [found] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, GUEST_EMAIL));
  if (found) return found.id;
  const created = await auth.api.signUpEmail({ body: { email: GUEST_EMAIL, password: guestPassword(), name: "Guest" } });
  return created.user.id;
}
