import { parseHlc, parseId, parseOperation, ParseError } from "@rota/core";
import { fingerprintOf } from "./fingerprint.js";
import { IdempotencyMismatchError, SequenceGapError } from "./errors.js";

function parseWireOperation(raw, path) {
  if (raw === null || typeof raw !== "object") throw new ParseError(path, "must be an object");
  const { type, payload } = parseOperation({ type: raw.type, payload: raw.payload }, path);
  const clientSeq = raw.clientSeq;
  if (!Number.isSafeInteger(clientSeq) || clientSeq < 1) throw new ParseError(`${path}.clientSeq`, "must be 1 or more");
  const observedSeq = raw.observedSeq;
  if (!Number.isSafeInteger(observedSeq) || observedSeq < 0) throw new ParseError(`${path}.observedSeq`, "must be 0 or more");
  return Object.freeze({ clientSeq, hlc: parseHlc(raw.hlc, `${path}.hlc`), observedSeq, type, payload });
}

export function parseBatch(clientId, rawOps) {
  parseId(clientId, "clientId");
  if (!Array.isArray(rawOps)) throw new ParseError("ops", "must be an array");
  return rawOps.map((raw, index) => parseWireOperation(raw, `ops[${index}]`));
}

export async function checkBatchOrder(tx, clientId, operations) {
  let expected = (await tx.lastClientSeq(clientId)) + 1;
  for (const operation of operations) {
    const stored = await tx.outcomeOf(clientId, operation.clientSeq);
    if (stored) {
      if (stored.fingerprint !== fingerprintOf(operation)) {
        throw new IdempotencyMismatchError(clientId, operation.clientSeq);
      }
    } else if (operation.clientSeq === expected) {
      expected += 1;
    } else {
      throw new SequenceGapError(clientId, expected, operation.clientSeq);
    }
  }
}
