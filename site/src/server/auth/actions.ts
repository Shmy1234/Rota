"use server";

import { redirect } from "next/navigation";
import { auth } from ".";
import { GUEST_EMAIL } from "../env";
import { ensureGuest, guestPassword } from "./guest";

const safeNext = (value: FormDataEntryValue | null) => {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/app") && !next.startsWith("//") ? next : "/app";
};

export async function startDemo(form: FormData) {
  await ensureGuest();
  await auth.api.signInEmail({ body: { email: GUEST_EMAIL, password: guestPassword() } });
  redirect(safeNext(form.get("next")));
}
