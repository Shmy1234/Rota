import { describe, expect, it } from "vitest";
import { citationHref } from "@/components/ai/Answer";
import { splitIds } from "@/components/library/types";
import { breadcrumbs, descendants } from "@/server/library/queries";
import { contextFor, fairSuggestion, stubAnswer } from "@/server/ai/context";
import { sanitizeCitations } from "@/server/ai/copilot";
import { readSchedule, readSync } from "@/server/runs/files";
import { conflictsIn, minutesOf } from "@/server/runs/views";

const tight = readSchedule("schedule-30h-daily");

describe("fair suggestion", () => {
  const picks = fairSuggestion(tight);

  it("only picks people the ledger would confirm and keeps them under the cap", () => {
    expect(picks.length).toBeGreaterThan(0);
    for (const pick of picks) {
      expect(tight.claims).toContainEqual(expect.objectContaining({ shiftId: pick.shiftId, personId: pick.personId, outcome: "confirmed" }));
      const person = tight.people.find((p) => p.id === pick.personId)!;
      expect(pick.minutes).toBeLessThanOrEqual(person.maxWeeklyMinutes);
    }
  });

  it("gives each open shift to the eligible person with the fewest hours", () => {
    const first = picks[0];
    const shift = tight.shifts.find((s) => s.shiftId === first.shiftId)!;
    const eligible = tight.claims.filter((c) => c.shiftId === first.shiftId && c.outcome === "confirmed").map((c) => tight.hours[c.personId] ?? 0);
    expect(first.minutes - minutesOf(shift)).toBe(Math.min(...eligible));
  });

  it("suggests nothing for a full week", () => {
    expect(fairSuggestion(readSchedule("schedule-35h-daily"))).toEqual([]);
  });

  it("never introduces overlapping or short-rest conflicts across accumulated picks", () => {
    const person = tight.people.find((p) => p.kind === "staff")!;
    const a = { shiftId: "s-a", role: person.roles[0], start: "2030-01-14T08:00:00Z", end: "2030-01-14T14:00:00Z", capacity: 1, undesirable: false, assigned: [] };
    const b = { shiftId: "s-b", role: person.roles[0], start: "2030-01-14T16:00:00Z", end: "2030-01-14T22:00:00Z", capacity: 1, undesirable: true, assigned: [] };
    const synthetic = {
      ...tight,
      people: [person],
      hours: { [person.id]: 0 },
      shifts: [a, b],
      claims: [
        { shiftId: "s-a", personId: person.id, outcome: "confirmed" as const },
        { shiftId: "s-b", personId: person.id, outcome: "confirmed" as const },
      ],
    };
    const drafted = fairSuggestion(synthetic);
    expect(drafted).toHaveLength(1);
    const updatedShifts = synthetic.shifts.map((s) =>
      drafted.some((p) => p.shiftId === s.shiftId) ? { ...s, assigned: [person.id] } : s
    );
    expect(conflictsIn({ ...synthetic, shifts: updatedShifts })).toEqual([]);
  });
});

describe("stub answers", () => {
  it("cites every shift it suggests", () => {
    const text = stubAnswer(tight);
    for (const pick of fairSuggestion(tight)) expect(text).toContain(`[shift:${pick.shiftId}]`);
  });

  it("cites ledger entries for sync scenes", () => {
    expect(stubAnswer(readSync("sync-race-2-phones-order-1"))).toMatch(/\[seq:\d+\]/);
  });

  it("asks for a run when none is chosen", () => {
    expect(stubAnswer(undefined)).toMatch(/schedule or a sync scene/);
  });

  it("builds model context from the run alone", () => {
    expect(contextFor(tight)).toContain(tight.title);
  });
});

describe("helpers", () => {
  it("links citations to the cited shift or ledger entry", () => {
    expect(citationHref("shift", "2030-01-07-open", "r1")).toBe("/app/shifts/r1?shift=2030-01-07-open");
    expect(citationHref("shift", "2030-01-14-close", "sync-race-2-phones-order-1", "sync")).toBe("/app/sync/sync-race-2-phones-order-1?shift=2030-01-14-close");
    expect(citationHref("seq", "163", "r2")).toBe("/app/sync/r2?seq=163");
    expect(citationHref("shift", "x")).toBeUndefined();
  });

  it("strips unknown citations from model output", () => {
    const sync = readSync("sync-race-2-phones-order-1");
    const validShift = sync.shiftIds[0];
    const validSeq = sync.ledger[0].seq;
    const raw = `Keep [shift:${validShift}] and [seq:${validSeq}] but drop [shift:fake-shift] and [seq:999999].`;
    expect(sanitizeCitations(raw, sync)).toBe(`Keep [shift:${validShift}] and [seq:${validSeq}] but drop fake-shift and 999999.`);
  });

  it("splits library selections into items and folders", () => {
    expect(splitIds(["i:a", "f:b", "i:c"])).toEqual({ items: ["a", "c"], folders: ["b"] });
  });

  it("walks folder trees for breadcrumbs and moves", () => {
    const folders = [{ id: "a", name: "A", parentId: null }, { id: "b", name: "B", parentId: "a" }, { id: "c", name: "C", parentId: "b" }];
    expect(breadcrumbs(folders, "c").map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect([...descendants(folders, "a")].sort()).toEqual(["a", "b", "c"]);
    expect(descendants(folders, "c").has("a")).toBe(false);
  });
});
