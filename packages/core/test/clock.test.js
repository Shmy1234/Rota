import assert from "node:assert/strict";
import { test } from "node:test";
import { compareHlc, compareStamps, parseHlc, receiveHlc, tickHlc, ZERO_HLC, ParseError }
  from "../src/index.js";

test("tick follows the wall clock and counts within one millisecond", () => {
  const first = tickHlc(ZERO_HLC, 1000);
  assert.deepEqual(first, { wallMs: 1000, counter: 0 });
  assert.deepEqual(tickHlc(first, 1000), { wallMs: 1000, counter: 1 });
  assert.deepEqual(tickHlc(first, 1500), { wallMs: 1500, counter: 0 });
});

test("tick never goes backwards when the wall clock does", () => {
  const ahead = { wallMs: 5000, counter: 3 };
  assert.deepEqual(tickHlc(ahead, 100), { wallMs: 5000, counter: 4 });
});

test("receive moves past every timestamp seen", () => {
  const local = { wallMs: 1000, counter: 2 };
  assert.deepEqual(receiveHlc(local, { wallMs: 1000, counter: 7 }, 900), { wallMs: 1000, counter: 8 });
  assert.deepEqual(receiveHlc(local, { wallMs: 4000, counter: 1 }, 900), { wallMs: 4000, counter: 2 });
  assert.deepEqual(receiveHlc(local, { wallMs: 500, counter: 9 }, 900), { wallMs: 1000, counter: 3 });
  assert.deepEqual(receiveHlc(local, { wallMs: 500, counter: 9 }, 2000), { wallMs: 2000, counter: 0 });
});

test("results of tick and receive are strictly greater than their inputs", () => {
  const local = { wallMs: 1000, counter: 2 };
  const seen = { wallMs: 1000, counter: 2 };
  assert.ok(compareHlc(receiveHlc(local, seen, 0), local) > 0);
  assert.ok(compareHlc(receiveHlc(local, seen, 0), seen) > 0);
  assert.ok(compareHlc(tickHlc(local, 0), local) > 0);
});

test("compareHlc orders by wall clock then counter", () => {
  assert.ok(compareHlc({ wallMs: 1, counter: 9 }, { wallMs: 2, counter: 0 }) < 0);
  assert.ok(compareHlc({ wallMs: 2, counter: 1 }, { wallMs: 2, counter: 0 }) > 0);
  assert.equal(compareHlc({ wallMs: 2, counter: 1 }, { wallMs: 2, counter: 1 }), 0);
});

test("parseHlc accepts non-negative integers only", () => {
  assert.deepEqual(parseHlc({ wallMs: 10, counter: 0 }, "hlc"), { wallMs: 10, counter: 0 });
  for (const bad of [null, {}, { wallMs: -1, counter: 0 }, { wallMs: 1.5, counter: 0 },
    { wallMs: 1, counter: "0" }, { wallMs: 1, counter: 0, extra: 1 }]) {
    assert.throws(() => parseHlc(bad, "hlc"), ParseError);
  }
});

test("stamps order by wall clock, counter, client id by code unit, then client sequence", () => {
  const stamp = (wallMs, counter, clientId, clientSeq) => ({ hlc: { wallMs, counter }, clientId, clientSeq });
  assert.ok(compareStamps(stamp(2, 0, "a", 1), stamp(1, 9, "z", 9)) > 0);
  assert.ok(compareStamps(stamp(1, 2, "a", 1), stamp(1, 1, "z", 9)) > 0);
  assert.ok(compareStamps(stamp(1, 1, "b", 1), stamp(1, 1, "a", 9)) > 0);
  assert.ok(compareStamps(stamp(1, 1, "B", 1), stamp(1, 1, "a", 1)) < 0);
  assert.ok(compareStamps(stamp(1, 1, "a", 2), stamp(1, 1, "a", 1)) > 0);
  assert.equal(compareStamps(stamp(1, 1, "a", 1), stamp(1, 1, "a", 1)), 0);
});

test("compareStamps defines a strict total order across tie-break levels", () => {
  const ordered = [
    { hlc: { wallMs: 0, counter: 0 }, clientId: "A", clientSeq: 1 },
    { hlc: { wallMs: 0, counter: 0 }, clientId: "A", clientSeq: 2 },
    { hlc: { wallMs: 0, counter: 0 }, clientId: "AA", clientSeq: 1 },
    { hlc: { wallMs: 0, counter: 0 }, clientId: "a", clientSeq: 1 },
    { hlc: { wallMs: 0, counter: 1 }, clientId: "A", clientSeq: 1 },
    { hlc: { wallMs: 1, counter: 0 }, clientId: "A", clientSeq: 1 },
  ];
  for (let i = 0; i < ordered.length; i += 1) {
    assert.equal(compareStamps(ordered[i], ordered[i]), 0);
    for (let j = i + 1; j < ordered.length; j += 1) {
      assert.ok(compareStamps(ordered[i], ordered[j]) < 0);
      assert.ok(compareStamps(ordered[j], ordered[i]) > 0);
    }
  }
});

test("receiveHlc preserves monotonicity when remote clock is equal or behind", () => {
  const local = { wallMs: 5000, counter: 4 };
  assert.deepEqual(receiveHlc(local, { wallMs: 5000, counter: 1 }, 5000), { wallMs: 5000, counter: 5 });
  assert.deepEqual(receiveHlc(local, { wallMs: 5000, counter: 4 }, 1000), { wallMs: 5000, counter: 5 });
  assert.deepEqual(receiveHlc(ZERO_HLC, ZERO_HLC, 0), { wallMs: 0, counter: 1 });
  assert.throws(() => parseHlc({ wallMs: Number.NaN, counter: 0 }, "hlc"), ParseError);
  assert.throws(() => parseHlc({ wallMs: Number.POSITIVE_INFINITY, counter: 0 }, "hlc"), ParseError);
  assert.throws(() => parseHlc({ wallMs: 0, counter: -1 }, "hlc"), ParseError);
  assert.deepEqual(parseHlc({ wallMs: 0, counter: 0 }, "hlc"), { wallMs: 0, counter: 0 });
});
