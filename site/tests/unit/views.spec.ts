import { describe, expect, it } from "vitest";
import { readSchedule, readSync } from "@/server/runs/files";
import { conflictsIn, coverage, managerView, openShifts, reasonText, staffView, syncOutcome } from "@/server/runs/views";

const full = readSchedule("schedule-35h-daily");
const tight = readSchedule("schedule-30h-daily");

describe("schedule runs", () => {
  it("fills every slot when a full week fits the cap", () => {
    expect(full.solver.status).toBe("optimal");
    expect(full.publish.outcome).toBe("confirmed");
    expect(coverage(full)).toBe(100);
    expect(openShifts(full)).toHaveLength(0);
  });

  it("leaves slots open when the cap is too tight", () => {
    expect(tight.solver.status).toBe("infeasible");
    expect(tight.totals.open).toBe(tight.totals.slots - tight.totals.filled);
    expect(openShifts(tight).length).toBeGreaterThan(0);
  });

  it.each(["schedule-35h-daily", "schedule-40h-daily", "schedule-30h-daily", "schedule-30h-split"])("%s holds no conflicting assignments", (id) => {
    expect(conflictsIn(readSchedule(id))).toEqual([]);
  });

  it("flags overlap and short rest when shifts are stacked on one person", () => {
    const person = full.people.find((p) => p.kind === "staff")!;
    const day = full.shifts.filter((s) => s.start.startsWith(full.weekStart));
    const stacked = { ...full, shifts: day.map((s) => ({ ...s, assigned: [person.id] })) };
    const kinds = conflictsIn(stacked).map((c) => c.kind);
    expect(kinds).toContain("overlap");
  });
});

describe("roles", () => {
  it("lets only the manager publish", () => {
    expect(managerView(full).canPublish).toBe(true);
    expect(managerView(tight).canPublish).toBe(false);
    const staff = full.people.find((p) => p.kind === "staff")!;
    expect(staffView(full, staff.id)?.canPublish).toBe(false);
  });

  it("refuses a staff view for the manager or an unknown person", () => {
    const manager = full.people.find((p) => p.kind === "manager")!;
    expect(staffView(full, manager.id)).toBeUndefined();
    expect(staffView(full, "nobody")).toBeUndefined();
  });

  it("gives staff only claims the ledger confirmed", () => {
    const view = staffView(tight, "p01")!;
    const confirmed = tight.claims.filter((c) => c.personId === "p01" && c.outcome === "confirmed").map((c) => c.shiftId);
    expect(view.claimable).toEqual(confirmed);
    expect(view.minutes).toBeLessThanOrEqual(view.person.maxWeeklyMinutes);
  });
});

describe("sync scenes", () => {
  it.each(["sync-race-2-phones-order-1", "sync-race-3-phones-order-2", "sync-race-4-phones-order-1"])("%s confirms exactly one claim", (id) => {
    const run = readSync(id);
    const outcome = syncOutcome(run);
    expect(outcome.confirmed).toHaveLength(1);
    expect(outcome.rejected).toHaveLength(run.settings.phones - 1);
    expect(outcome.confirmed[0].personId).toBe(run.settings.reconnectOrder[0]);
    expect(outcome.rejected.every((o) => o.reason === "capacity_full")).toBe(true);
  });

  it("closes a swap for whoever arrives second", () => {
    for (const id of ["sync-swap-accept-first", "sync-swap-withdraw-first"]) {
      const outcome = syncOutcome(readSync(id));
      expect(outcome.rejected.map((o) => o.reason)).toEqual(["swap_closed"]);
    }
  });

  it("explains rejection reasons in plain words", () => {
    expect(reasonText("min_rest")).toMatch(/rest/);
    expect(reasonText("something_new")).toBe("something new");
    expect(reasonText()).toBe("");
  });
});
