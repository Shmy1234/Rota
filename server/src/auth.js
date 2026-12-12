import { sqliteSessions } from "./sessions.js";
import { randomBytes, createHash } from "node:crypto";
import { hashPassword, verifyPassword } from "./passwords.js";
import { issueToken, verifyToken } from "./tokens.js";

export async function createAuth({ people, secret, clock, throttle, sessions = sqliteSessions().sessions }) {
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
    const now = clock.now();
    const deadline = now + 30 * 86400_000;
    const refreshToken = newToken();
    await sessions.create(digest(refreshToken), id, deadline, now);
    return issue({ id, kind }, deadline, refreshToken);
  }

  const newToken = () => randomBytes(32).toString("base64url");
  const digest = (value) => createHash("sha256").update(value).digest("hex");
  const validToken = (value) => typeof value === "string" && value.length === 43;

  function issue(person, deadline, refreshToken) {
    const now = clock.now();
    const { token, expiresAt } = issueToken(secret, person, now);
    return { status: 200, token, expiresAt, person, refreshToken, refreshExpiresAt: new Date(deadline).toISOString() };
  }

  async function refresh(value) {
    if (!validToken(value)) return undefined;
    const next = newToken();
    const row = await sessions.rotate(digest(value), digest(next), clock.now());
    if (!row) return undefined;
    const person = people.find(({ id }) => id === row.person_id);
    if (!person) return undefined;
    return issue({ id: person.id, kind: person.kind }, Number(row.deadline), next);
  }

  async function logout(value) {
    if (validToken(value)) await sessions.revoke(digest(value));
  }

  function authenticate(header) {
    const token = /^Bearer (.+)$/.exec(header ?? "")?.[1];
    const claims = verifyToken(secret, token, clock.now());
    return claims && accounts.size > 0 ? { personId: claims.sub } : undefined;
  }

  return Object.freeze({ login, authenticate, refresh, logout });
}
