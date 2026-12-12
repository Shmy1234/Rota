import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { mondayOf } from "@rota/core";

const cwd = fileURLToPath(new URL("../../", import.meta.url));
const local = fileURLToPath(new URL(process.platform === "win32" ?
  "../../.venv/Scripts/python.exe" : "../../.venv/bin/python", import.meta.url));

function run(problem) {
  const python = process.env.SOLVER_PYTHON || (existsSync(local) ? local : process.platform === "win32" ? "python" : "python3");
  return new Promise((resolve, reject) => {
    const child = execFile(python, ["-m", "rota_solver"], {
      cwd, timeout: 30000, windowsHide: true, killSignal: "SIGKILL",
      env: { ...process.env, OPENBLAS_NUM_THREADS: "1", OMP_NUM_THREADS: "1" },
    }, (error, stdout) => {
      if (error) return reject(error);
      try { resolve(JSON.parse(stdout)); } catch (failure) { reject(failure); }
    });
    child.stdin.on("error", reject);
    child.stdin.end(JSON.stringify(problem));
  });
}

export function scheduleProblem(org, state, weekStart, seed, now) {
  const shifts = Object.entries(state.shifts)
    .filter(([, s]) => !s.cancelled && mondayOf(org, s.start) === weekStart)
    .map(([id, s]) => ({ id, ...s }));
  const ids = new Set(shifts.map(s => s.id));
  const fixed = state.assignments.filter(a => ids.has(a.shiftId));
  const outside = state.assignments.filter(a => !ids.has(a.shiftId));
  const availability = [];
  const preferences = [];
  const people = org.people.map(({ id, roles, maxWeeklyMinutes }) => ({ id, roles, maxWeeklyMinutes }));
  for (const { id: personId } of people) {
    const windows = Object.values(state.availability[personId] ?? {}).flat();
    for (const shift of shifts) {
      const preference = state.preferences[personId]?.[shift.id];
      if (preference) preferences.push({ personId, shiftId: shift.id, preference });
      const start = Date.parse(shift.start);
      const end = Date.parse(shift.end);
      if (start <= now || !windows.some(w => Date.parse(w.start) <= start && Date.parse(w.end) >= end)) continue;
      const conflict = outside.some(a => {
        const other = state.shifts[a.shiftId];
        return a.personId === personId &&
          Math.max(start - Date.parse(other.end), Date.parse(other.start) - end) < org.minRestMinutes * 60000;
      });
      if (!conflict) availability.push({ personId, start: shift.start, end: shift.end });
    }
  }
  return { version: 1, seed, timeLimitSeconds: 20, timezone: org.timezone,
    minRestMinutes: org.minRestMinutes, shifts, people, fixed, availability, preferences };
}

export function registerGeneration(app, org, ledger, config) {
  let busy = false;
  app.post("/v1/schedule/generate", async (request, reply) => {
    if (!org.people.some(p => p.id === request.session.personId && p.kind === "manager")) {
      return reply.code(403).send({ error: "forbidden" });
    }
    const { weekStart } = request.body ?? {};
    const monday = new Date(weekStart);
    if (monday.getUTCDay() !== 1 || monday.toISOString().slice(0, 10) !== weekStart) {
      return reply.code(400).send({ error: "invalid_week" });
    }
    if (busy) return reply.code(429).send({ error: "solver_busy" });
    busy = true;
    try {
      const problem = scheduleProblem(org, await ledger.state(), weekStart, config.randomSeed, Date.now());
      return await run(problem);
    } catch {
      return reply.code(503).send({ error: "solver_unavailable" });
    } finally {
      busy = false;
    }
  });
}
