import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(argon2);
const PARAMETERS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };

function digest(password, salt) {
  return derive("argon2id", { message: password, nonce: salt, ...PARAMETERS });
}

export async function hashPassword(password, salt = randomBytes(16)) {
  const hash = await digest(password, salt);
  return Object.freeze({ salt, hash });
}

export async function verifyPassword(password, record) {
  const candidate = await digest(password, record.salt);
  return timingSafeEqual(candidate, record.hash);
}
