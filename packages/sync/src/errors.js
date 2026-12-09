export class SequenceGapError extends Error {
  constructor(clientId, expected, received) {
    super(`client ${clientId} expected sequence ${expected} but received ${received}`);
    this.name = "SequenceGapError";
  }
}

export class IdempotencyMismatchError extends Error {
  constructor(clientId, clientSeq) {
    super(`client ${clientId} sequence ${clientSeq} was already processed with other content`);
    this.name = "IdempotencyMismatchError";
  }
}

export class DeviceBoundError extends Error {
  constructor(clientId) {
    super(`client ${clientId} belongs to another person`);
    this.name = "DeviceBoundError";
  }
}
