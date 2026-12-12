import { randomBytes, createHash } from "node:crypto";
import { hashPassword, verifyPassword } from "./passwords.js";
import { issueToken, verifyToken } from "./tokens.js";

export async function createAuth({ people, secret, clock, throttle }) {
  const accounts = new Map();
  for (const person of people) {
    accounts.set(person.username, { person, record: await hashPassword(person.password) });
  }
  const decoy = await hashPassword("decoy-password");

  async function login(username, password) {
    if (throttle.isBlocked(username)) return { status: 429, error: "too_many_attempts" };
    const account = accounts.get(username);
    const valid = await verifyPassword(password, account ? account.record : decoy);
    if (!account || !valid) {
      throttle.recordFailure(username);
      return { status: 401, error: "invalid_credentials" };
    }
    const { id, kind } = account.person;
    return issue({ id, kind }, clock.now() + 30 * 86400_000);
  }

  const sessions = new Map();
  const digest = (value) => createHash("sha256").update(value).digest("hex");

  function issue(person, deadline) {
    const now = clock.now();
    for (const [key, session] of sessions) if (session.deadline <= now) sessions.delete(key);
    const refreshToken = randomBytes(32).toString("base64url");
    sessions.set(digest(refreshToken), { person, deadline });
    const { token, expiresAt } = issueToken(secret, person, now);
    return { status: 200, token, expiresAt, person, refreshToken, refreshExpiresAt: new Date(deadline).toISOString() };
  }

  function consume(value) {
    if (typeof value !== "string" || value.length !== 43) return undefined;
    const key = digest(value);
    const session = sessions.get(key);
    sessions.delete(key);
    return session?.deadline > clock.now() ? session : undefined;
  }

  function refresh(value) {
    const session = consume(value);
    return session ? issue(session.person, session.deadline) : undefined;
  }

  function authenticate(header) {
    const token = /^Bearer (.+)$/.exec(header ?? "")?.[1];
    const claims = verifyToken(secret, token, clock.now());
    return claims && accounts.size > 0 ? { personId: claims.sub } : undefined;
  }

  return Object.freeze({ login, authenticate, refresh, logout: consume });
}
