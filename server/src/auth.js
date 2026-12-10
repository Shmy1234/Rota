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
    const issued = issueToken(secret, { id, kind }, clock.now());
    return { status: 200, token: issued.token, expiresAt: issued.expiresAt, person: { id, kind } };
  }

  function authenticate(header) {
    const token = /^Bearer (.+)$/.exec(header ?? "")?.[1];
    const claims = verifyToken(secret, token, clock.now());
    return claims && accounts.size > 0 ? { personId: claims.sub } : undefined;
  }

  return Object.freeze({ login, authenticate });
}
