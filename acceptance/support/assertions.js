import assert from "node:assert/strict";
import { normalize } from "./devices.js";

const FINAL_STATUSES = new Set(["accepted", "confirmed", "rejected"]);
const ACKNOWLEDGED = new Set(["accepted", "confirmed"]);

export function assertConverged(devices, ledgerState, label) {
  const expected = normalize(ledgerState);
  for (const device of devices) {
    const view = normalize(device.replica.view());
    const who = `${label}, ${device.clientId}`;
    assert.deepEqual(view.confirmed, expected, `${who}: confirmed state differs from the ledger`);
    assert.deepEqual(view.local, expected, `${who}: local state differs from the ledger`);
    assert.deepEqual(view.pending, [], `${who}: operations still pending`);
    for (let clientSeq = 1; clientSeq <= device.submitted; clientSeq += 1) {
      const { status } = device.replica.status(clientSeq);
      assert.ok(FINAL_STATUSES.has(status), `${who}: operation ${clientSeq} is ${status}`);
    }
  }
}

export function acknowledgedOperations(devices) {
  const acknowledged = [];
  for (const device of devices) {
    for (let clientSeq = 1; clientSeq <= device.submitted; clientSeq += 1) {
      const status = device.replica.status(clientSeq);
      if (ACKNOWLEDGED.has(status.status)) {
        acknowledged.push({ clientId: device.clientId, clientSeq, seq: status.seq });
      }
    }
  }
  return acknowledged;
}

export function assertAcknowledgedInLog(devices, log, label) {
  const bySeq = new Map(log.map((entry) => [entry.seq, entry]));
  const acknowledged = acknowledgedOperations(devices);
  assert.ok(acknowledged.length > 0, `${label}: nothing was acknowledged`);
  for (const { clientId, clientSeq, seq } of acknowledged) {
    const entry = bySeq.get(seq);
    assert.ok(entry, `${label}: acknowledged ${clientId}#${clientSeq} is missing from the log`);
    const origin = [entry.clientId, entry.clientSeq];
    assert.deepEqual(origin, [clientId, clientSeq], `${label}: seq ${seq}`);
  }
}
