export type Person = { id: string; name: string; kind: "manager" | "staff"; roles: string[]; maxWeeklyMinutes: number };
export type Window = { start: string; end: string };
export type RunShift = {
  shiftId: string; role: string; start: string; end: string; capacity: number; undesirable: boolean; assigned: string[];
};
export type Claim = { shiftId: string; personId: string; outcome: "confirmed" | "rejected"; reason?: string };
export type Totals = { slots: number; filled: number; open: number };

export type ScheduleRun = {
  id: string; kind: "schedule"; title: string; weekStart: string; seed: number;
  settings: { weeklyHours: number; availability: "daily" | "split"; availabilityLabel: string };
  solver: { status: string; proposed: number; metrics: { undesirableSpread: number; undesirableCounts: Record<string, number> } };
  publish: { outcome: string; reason?: string };
  people: Person[]; before: Totals; totals: Totals; shifts: RunShift[];
  hours: Record<string, number>; availability: Record<string, Record<string, Window[]>>; claims: Claim[];
};

export type PhoneOp = { label: string; status: "pending" | "confirmed" | "rejected" | "accepted"; seq?: number; reason?: string };
export type Frame = {
  label: string; ledgerHead: number;
  phones: { personId: string; name: string; online: boolean; ops: PhoneOp[] }[];
};
export type SyncRun = {
  id: string; kind: "sync"; title: string; seed: number; shiftIds: string[];
  settings: { scenario: "last-slot" | "swap" | "rest-rule"; phones: number; reconnectOrder: string[] };
  frames: Frame[];
  ledger: { seq: number; actorId: string; type: string; payload: Record<string, unknown> }[];
};

export type Run = ScheduleRun | SyncRun;
export type RunSummary = { id: string; kind: Run["kind"]; title: string; settings: Run["settings"] };
