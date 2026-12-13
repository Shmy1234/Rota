import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { applyExclusive, emptyModel, parseOrganization, replayEntry } from "@rota/core";
import { createLedger, createReplica, directTransport, memoryLedgerStore, memoryReplicaStore } from "@rota/sync";
import { scheduleProblem } from "../../server/src/generate.js";
import { nextMonday, seedDemo } from "../../server/src/seed.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const OUT = fileURLToPath(new URL("../data/runs/", import.meta.url));
const NOW = Date.UTC(2030, 0, 2, 9);
const SEED = 7;
const fixture = JSON.parse(readFileSync(`${ROOT}server/fixtures/cafe.json`, "utf8"));
const python = [".venv/Scripts/python.exe", ".venv/bin/python"].map((p) => ROOT + p).find(existsSync) ?? "python3";

const AVAILABILITY = {
  daily: { label: "Everyone 06:00 to 22:00, every day", windows: () => [["06:00", "22:00"]] },
  split: {
    label: "Early crew 06:00 to 15:00, late crew 12:00 to 22:00",
    windows: (index) => (index % 2 === 0 ? [["06:00", "15:00"]] : [["12:00", "22:00"]]),
  },
};
const HOURS = [30, 35, 40];

function orgWith(weeklyHours) {
  const people = fixture.people.map(({ id, name, kind, roles, maxWeeklyMinutes }) => ({
    id, name, kind, roles, maxWeeklyMinutes: kind === "staff" ? weeklyHours * 60 : maxWeeklyMinutes,
  }));
  return { ...fixture.org, people };
}

function wire(clientSeq, type, payload, wallMs = NOW) {
  return { clientSeq, hlc: { wallMs, counter: clientSeq }, observedSeq: 0, type, payload };
}

async function seededLedger(org) {
  const ledger = createLedger({ org, store: memoryLedgerStore(), clock: { now: () => NOW } });
  await seedDemo({ ledger, org, clock: { now: () => NOW } });
  return ledger;
}

async function setAvailability(ledger, org, pattern) {
  const monday = nextMonday(NOW);
  const dates = Array.from({ length: 7 }, (_, d) => new Date(monday + d * 86_400_000).toISOString().slice(0, 10));
  const staff = org.people.filter((p) => p.kind === "staff");
  const ops = staff.flatMap((person, index) => dates.map((date) => ({
    type: "set_availability",
    payload: { personId: person.id, date, windows: pattern.windows(index).map(([from, to]) => ({
      start: `${date}T${from}:00Z`, end: `${date}T${to}:00Z` })) },
  })));
  await ledger.submit("m01", "availability", ops.map((op, i) => wire(i + 1, op.type, op.payload, NOW + 60_000)));
}

function solve(problem) {
  const out = execFileSync(python, ["-m", "rota_solver"], {
    cwd: ROOT, input: JSON.stringify(problem), env: { ...process.env, OPENBLAS_NUM_THREADS: "1", OMP_NUM_THREADS: "1" },
  });
  return JSON.parse(out.toString());
}

async function modelOf(ledger, org) {
  const parsed = parseOrganization(org, "org");
  const { entries } = await ledger.read(0, 5000);
  return entries.reduce((model, entry) => replayEntry(model, parsed, entry), emptyModel());
}

function claimChecks(model, org, state) {
  const parsed = parseOrganization(org, "org");
  const open = Object.entries(state.shifts).filter(([id, s]) =>
    state.assignments.filter((a) => a.shiftId === id).length < s.capacity);
  return open.flatMap(([shiftId]) => org.people.filter((p) => p.kind === "staff").map((person) => {
    const entry = { actorId: person.id, clientId: `check-${person.id}`, clientSeq: 1,
      hlc: { wallMs: NOW, counter: 0 }, type: "claim_shift", payload: { shiftId, personId: person.id } };
    const verdict = applyExclusive(model, { org: parsed, nowMs: NOW }, entry);
    return verdict.ok ? { shiftId, personId: person.id, outcome: "confirmed" }
      : { shiftId, personId: person.id, outcome: "rejected", reason: verdict.reason };
  }));
}

function minutesOf(shift) {
  return (Date.parse(shift.end) - Date.parse(shift.start)) / 60_000;
}

function summarize(state, org) {
  const shifts = Object.entries(state.shifts).map(([shiftId, s]) => ({
    shiftId, role: s.role, start: s.start, end: s.end, capacity: s.capacity, undesirable: s.undesirable,
    assigned: state.assignments.filter((a) => a.shiftId === shiftId).map((a) => a.personId),
  })).sort((a, b) => a.start.localeCompare(b.start) || a.shiftId.localeCompare(b.shiftId));
  const hours = Object.fromEntries(org.people.map((p) => [p.id, state.assignments
    .filter((a) => a.personId === p.id).reduce((sum, a) => sum + minutesOf(state.shifts[a.shiftId]), 0)]));
  const slots = shifts.reduce((sum, s) => sum + s.capacity, 0);
  const filled = shifts.reduce((sum, s) => sum + s.assigned.length, 0);
  return { shifts, hours, totals: { slots, filled, open: slots - filled } };
}

async function scheduleRun(weeklyHours, availabilityKey) {
  const org = orgWith(weeklyHours);
  const ledger = await seededLedger(org);
  await setAvailability(ledger, org, AVAILABILITY[availabilityKey]);
  const before = summarize(await ledger.state(), org).totals;
  const weekStart = new Date(nextMonday(NOW)).toISOString().slice(0, 10);
  const proposal = solve(scheduleProblem(org, await ledger.state(), weekStart, SEED, NOW));
  const [publish] = proposal.assignments.length > 0
    ? await ledger.submit("m01", "publisher", [wire(1, "publish_assignments", { assignments: proposal.assignments })])
    : [{ outcome: "not_submitted" }];
  const state = await ledger.state();
  const { shifts, hours, totals } = summarize(state, org);
  return {
    id: `schedule-${weeklyHours}h-${availabilityKey}`, kind: "schedule",
    title: `${weeklyHours}-hour cap, ${availabilityKey === "daily" ? "open availability" : "split crews"}`,
    settings: { weeklyHours, availability: availabilityKey, availabilityLabel: AVAILABILITY[availabilityKey].label },
    weekStart, seed: SEED,
    solver: { status: proposal.status, metrics: proposal.metrics, proposed: proposal.assignments.length },
    publish: { outcome: publish.outcome, ...(publish.reason ? { reason: publish.reason } : {}) },
    people: org.people, before, totals, shifts, hours, availability: state.availability,
    claims: claimChecks(await modelOf(ledger, org), org, state),
  };
}

function shuffle(items, seed) {
  const out = [...items];
  let s = seed;
  for (let i = out.length - 1; i > 0; i -= 1) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function phone(ledger, org, personId) {
  const replica = await createReplica({ clientId: `phone-${personId}`, actorId: personId, org,
    store: memoryReplicaStore(), clock: { now: () => NOW } });
  const transport = directTransport(ledger, personId);
  await replica.sync(transport);
  return { personId, replica, transport, seqs: [] };
}

function frame(label, phones, ledgerHead, org) {
  const name = (id) => org.people.find((p) => p.id === id).name;
  return {
    label, ledgerHead,
    phones: phones.map((p) => ({ personId: p.personId, name: name(p.personId), online: p.online ?? true,
      ops: p.seqs.map(({ seq, label: opLabel }) => ({ label: opLabel, ...p.replica.status(seq) })) })),
  };
}

async function head(ledger) {
  return (await ledger.read(0, 1)).head;
}

async function playScene(ledger, org, phones, queue, order) {
  const frames = [frame("Everyone synced the published week", phones, await head(ledger), org)];
  for (const p of phones) p.online = false;
  for (const { personId, op, label } of queue) {
    const target = phones.find((p) => p.personId === personId);
    target.seqs.push({ seq: (await target.replica.submit(op)).clientSeq, label });
  }
  frames.push(frame("Offline: each phone queues its action locally", phones, await head(ledger), org));
  for (const personId of order) {
    const target = phones.find((p) => p.personId === personId);
    target.online = true;
    await target.replica.sync(target.transport);
    frames.push(frame(`${org.people.find((p) => p.id === personId).name} reconnects and syncs`, phones, await head(ledger), org));
  }
  for (const p of phones) await p.replica.sync(p.transport);
  frames.push(frame("Every phone pulls the same ordered log", phones, await head(ledger), org));
  return frames;
}

async function lastSlot(ledger) {
  const date = new Date(nextMonday(NOW) + 16 * 86_400_000).toISOString().slice(0, 10);
  const shift = { shiftId: `${date}-cover`, role: "barista", start: `${date}T19:00:00Z`, end: `${date}T22:00:00Z`,
    capacity: 1, undesirable: true };
  await ledger.submit("m01", "manager-cover", [wire(1, "create_shift", shift)]);
  return shift;
}

async function raceRun(count, seed) {
  const org = orgWith(35);
  const ledger = await seededLedger(org);
  const shift = await lastSlot(ledger);
  const ids = ["p03", "p04", "p05", "p06"].slice(0, count);
  const phones = await Promise.all(ids.map((id) => phone(ledger, org, id)));
  const queue = ids.map((personId) => ({ personId, label: `Claim ${shift.shiftId}`,
    op: { type: "claim_shift", payload: { shiftId: shift.shiftId, personId } } }));
  const order = shuffle(ids, seed);
  const frames = await playScene(ledger, org, phones, queue, order);
  return syncResult(`sync-race-${count}-phones-order-${seed}`, `${count} phones race for the last close slot`,
    { scenario: "last-slot", phones: count, reconnectOrder: order }, frames, ledger, [shift.shiftId]);
}

async function syncResult(id, title, settings, frames, ledger, shiftIds) {
  const { entries } = await ledger.read(0, 5000);
  const tail = entries.filter((e) => shiftIds.includes(e.payload.shiftId) || e.payload.swapId);
  return { id, kind: "sync", title, settings, seed: SEED, shiftIds, frames,
    ledger: tail.map(({ seq, actorId, type, payload }) => ({ seq, actorId, type, payload })) };
}

async function swapRun(acceptFirst) {
  const org = orgWith(35);
  const ledger = await seededLedger(org);
  const shift = await lastSlot(ledger);
  await ledger.submit("m01", "manager-assign", [wire(1, "assign", { shiftId: shift.shiftId, personId: "p03" })]);
  const [cal, dee] = await Promise.all(["p03", "p04"].map((id) => phone(ledger, org, id)));
  await cal.replica.submit({ type: "propose_swap", payload: { swapId: "swap-1", shiftId: shift.shiftId,
    toPersonId: "p04", counterShiftId: null } });
  await cal.replica.sync(cal.transport);
  await dee.replica.sync(dee.transport);
  cal.seqs = [];
  const queue = [
    { personId: "p04", label: "Accept swap-1", op: { type: "accept_swap", payload: { swapId: "swap-1" } } },
    { personId: "p03", label: "Withdraw swap-1", op: { type: "withdraw_swap", payload: { swapId: "swap-1" } } },
  ];
  const order = acceptFirst ? ["p04", "p03"] : ["p03", "p04"];
  const frames = await playScene(ledger, org, [cal, dee], queue, order);
  return syncResult(`sync-swap-${acceptFirst ? "accept" : "withdraw"}-first`,
    `Swap accepted and withdrawn offline, ${acceptFirst ? "accept" : "withdrawal"} arrives first`,
    { scenario: "swap", phones: 2, reconnectOrder: order }, frames, ledger, [shift.shiftId]);
}

async function backToBackRun() {
  const org = orgWith(35);
  const ledger = await seededLedger(org);
  const date = new Date(nextMonday(NOW) + 18 * 86_400_000).toISOString().slice(0, 10);
  const early = { shiftId: `${date}-extra-am`, role: "barista", start: `${date}T07:00:00Z`, end: `${date}T13:00:00Z`, capacity: 1, undesirable: false };
  const late = { shiftId: `${date}-extra-pm`, role: "barista", start: `${date}T15:00:00Z`, end: `${date}T21:00:00Z`, capacity: 1, undesirable: false };
  await ledger.submit("m01", "manager-extra", [wire(1, "create_shift", early), wire(2, "create_shift", late)]);
  const [cal] = await Promise.all([phone(ledger, org, "p03")]);
  const queue = [early, late].map((s) => ({ personId: "p03", label: `Claim ${s.shiftId}`,
    op: { type: "claim_shift", payload: { shiftId: s.shiftId, personId: "p03" } } }));
  const frames = await playScene(ledger, org, [cal], queue, ["p03"]);
  return syncResult("sync-back-to-back", "One phone claims two shifts on the same day while offline",
    { scenario: "rest-rule", phones: 1, reconnectOrder: ["p03"] }, frames, ledger, [early.shiftId, late.shiftId]);
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const runs = [];
  for (const hours of HOURS) for (const key of Object.keys(AVAILABILITY)) runs.push(await scheduleRun(hours, key));
  for (const count of [2, 3, 4]) for (const seed of [1, 2]) runs.push(await raceRun(count, seed));
  runs.push(await swapRun(true), await swapRun(false), await backToBackRun());
  for (const run of runs) writeFileSync(`${OUT}${run.id}.json`, `${JSON.stringify(run, null, 1)}\n`);
  const index = runs.map(({ id, kind, title, settings }) => ({ id, kind, title, settings }));
  writeFileSync(`${OUT}index.json`, `${JSON.stringify({ generatedFrom: "server/src/seed.js, rota_solver.py, @rota/sync",
    clock: new Date(NOW).toISOString(), runs: index }, null, 1)}\n`);
  console.log(`wrote ${runs.length} runs`);
}

await main();
