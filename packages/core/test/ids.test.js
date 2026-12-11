import assert from "node:assert/strict";
import { test } from "node:test";
import { instantMs, parseDate, parseId, parseInstant, ParseError } from "../src/index.js";

test("ids accept 1 to 64 characters of letters, digits, underscore and dash", () => {
  assert.equal(parseId("A-z_09", "id"), "A-z_09");
  assert.equal(parseId("x".repeat(64), "id").length, 64);
});

test("ids refuse empty, long, non-string and unusual characters", () => {
  for (const bad of ["", "x".repeat(65), 7, null, "a b", "a/b", "é"]) {
    assert.throws(() => parseId(bad, "id"), ParseError);
  }
});

test("instants are UTC at minute precision and must exist", () => {
  assert.equal(parseInstant("2030-01-07T06:30:00Z", "t"), "2030-01-07T06:30:00Z");
  for (const bad of ["2030-01-07T06:30:15Z", "2030-01-07T06:30Z", "2030-02-30T06:30:00Z",
    "2030-01-07T24:00:00Z", "2030-01-07T06:30:00+00:00", 5]) {
    assert.throws(() => parseInstant(bad, "t"), ParseError);
  }
});

test("instantMs converts a parsed instant to epoch milliseconds", () => {
  assert.equal(instantMs("2030-01-07T06:30:00Z"), Date.UTC(2030, 0, 7, 6, 30));
});

test("dates are real calendar days", () => {
  assert.equal(parseDate("2030-01-07", "d"), "2030-01-07");
  for (const bad of ["2030-1-7", "2030-02-30", "2030-13-01", "x", 3]) {
    assert.throws(() => parseDate(bad, "d"), ParseError);
  }
});

test("a parse error names the failing path", () => {
  assert.throws(() => parseId("", "payload.shiftId"), (error) => error.path === "payload.shiftId");
});
