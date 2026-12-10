import { createHmac, timingSafeEqual } from "node:crypto";

export const TOKEN_LIFETIME_SECONDS = 12 * 3600;
const HEADER = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");

function sign(unsigned, secret) {
  return createHmac("sha256", secret).update(unsigned).digest();
}

export function issueToken(secret, person, nowMs) {
  const iat = Math.floor(nowMs / 1000);
  const claims = { sub: person.id, kind: person.kind, iat, exp: iat + TOKEN_LIFETIME_SECONDS };
  const body = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const unsigned = `${HEADER}.${body}`;
  const token = `${unsigned}.${sign(unsigned, secret).toString("base64url")}`;
  return { token, claims, expiresAt: new Date(claims.exp * 1000).toISOString() };
}

export function verifyToken(secret, token, nowMs) {
  const parts = typeof token === "string" ? token.split(".") : [];
  if (parts.length !== 3 || parts[0] !== HEADER) return undefined;
  const expected = sign(`${parts[0]}.${parts[1]}`, secret);
  const given = Buffer.from(parts[2], "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return claims.exp * 1000 > nowMs && typeof claims.sub === "string" ? claims : undefined;
  } catch {
    return undefined;
  }
}
