import { tokenFor } from "./session.js";

const waiting = (companion) => companion.read().pending.length;
const signedOut = (companion) => ({
  status: `Signed out. ${waiting(companion)} change(s) stay on this phone until you sign in.`, needsSignIn: true,
});

export async function syncNow({ companion, session, nowMs, transportFor }) {
  const token = tokenFor(session, nowMs);
  if (!token) return signedOut(companion);
  try {
    const result = await companion.sync(transportFor(token));
    return { status: result.confirmed.length ? `Confirmed: ${result.confirmed.length}` : "Up to date", needsSignIn: false };
  } catch (error) {
    if (error?.status === 401) return signedOut(companion);
    return { status: `Offline. ${waiting(companion)} change(s) wait on this phone.`, needsSignIn: false };
  }
}
