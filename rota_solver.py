import json
import sys
from datetime import datetime, timezone
from itertools import combinations
from time import monotonic
from zoneinfo import ZoneInfo


def interval(row):
    start, end = (datetime.fromisoformat(row[k]) for k in ("start", "end"))
    if not start.tzinfo or not end.tzinfo or end <= start:
        raise ValueError
    return start, end


def indexed(rows):
    result = {row["id"]: row for row in rows}
    if len(result) != len(rows) or not all(isinstance(k, str) and k for k in result):
        raise ValueError
    return result


def key(row):
    return row["shiftId"], row["personId"]


class Problem:
    def __init__(self, data):
        if data["version"] != 1 or not 0 < data["timeLimitSeconds"] <= 30 or data["minRestMinutes"] < 0:
            raise ValueError
        self.limit = data["timeLimitSeconds"]
        self.seed = data["seed"] % 2147483647
        self.people = indexed(data["people"])
        self.shifts = indexed(data["shifts"])
        self.fixed = set(map(key, data["fixed"]))
        preferences = {}
        for row in data["preferences"]:
            mark = row["preference"]
            if mark not in ("prefer", "avoid", "neutral"):
                raise ValueError
            preferences[key(row)] = mark
        self.pref = {k: v for k, v in preferences.items() if v != "neutral"}
        self.times = {s: interval(row) for s, row in self.shifts.items()}
        zone = timezone.utc if data["timezone"] == "UTC" else ZoneInfo(data["timezone"])
        self.week = {s: a.astimezone(zone).isocalendar()[:2] for s, (a, b) in self.times.items()}
        self.seconds = {s: int((b-a).total_seconds()) for s, (a, b) in self.times.items()}
        self.late = {s for s, row in self.shifts.items() if row["undesirable"]}
        windows = [(r["personId"], *interval(r)) for r in data["availability"]]
        self.allowed = set()
        for s, row in self.shifts.items():
            if type(row["capacity"]) is not int or row["capacity"] < 1:
                raise ValueError
            a, b = self.times[s]
            for p, person in self.people.items():
                available = any(i == p and x <= a and y >= b for i, x, y in windows)
                if row["role"] in person["roles"] and (available or (s, p) in self.fixed):
                    self.allowed.add((s, p))
        self.eligible = {p for s, p in self.allowed if s in self.late}
        self.conflicts = []
        for s, t in combinations(self.shifts, 2):
            a, b = self.times[s]
            x, y = self.times[t]
            if max(x-b, a-y).total_seconds() < data["minRestMinutes"] * 60:
                self.conflicts.append((s, t))

    def result(self, status, chosen=()):
        counts = {p: sum(i == p and s in self.late for s, i in chosen) for p in self.people}
        values = [counts[p] for p in self.eligible] or [0]
        prefer = {k for k, v in self.pref.items() if v == "prefer"}
        avoid = {k for k, v in self.pref.items() if v == "avoid"}
        metrics = dict(undesirableSpread=max(values)-min(values), undesirableCounts=counts,
                       preferSatisfied=len(prefer.intersection(chosen)), preferTotal=len(prefer),
                       avoidViolated=len(avoid.intersection(chosen)), avoidTotal=len(avoid))
        return dict(version=1, status=status, metrics=metrics,
                    assignments=[dict(shiftId=s, personId=p) for s, p in sorted(chosen)])


def optimize(q, cp, solver):
    model = cp.CpModel()
    x = {k: model.new_bool_var("") for k in sorted(q.allowed)}
    for k in sorted(q.fixed):
        model.add(x[k] == 1)
    for s, row in q.shifts.items():
        model.add(sum(x.get((s, p), 0) for p in q.people) == row["capacity"])
    late = []
    for p, person in q.people.items():
        for s, t in q.conflicts:
            if (s, p) in x and (t, p) in x:
                model.add(x[s, p] + x[t, p] <= 1)
        for week in sorted(set(q.week.values())):
            model.add(sum(q.seconds[s]*x.get((s, p), 0) for s in q.shifts
                          if q.week[s] == week) <= person["maxWeeklyMinutes"] * 60)
        if p in q.eligible:
            late.append(sum(x.get((s, p), 0) for s in sorted(q.late)))
    high = model.new_int_var(0, len(q.late), "")
    low = model.new_int_var(0, len(q.late), "")
    model.add_max_equality(high, late or [0])
    model.add_min_equality(low, late or [0])
    model.minimize(10*(high-low) + sum({"prefer": -1, "avoid": 3}[v]*x.get(k, 0)
                                       for k, v in q.pref.items()))
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = q.seed
    solver.parameters.max_time_in_seconds = q.limit
    solver.parameters.max_deterministic_time = 1.0
    status = solver.solve(model)
    if status in (cp.OPTIMAL, cp.FEASIBLE):
        return q.result(solver.status_name(status).lower(), [k for k in x if solver.value(x[k])])
    return q.result("infeasible" if status == cp.INFEASIBLE else "unknown")


def fallback(q):
    deadline = monotonic() + min(q.limit, 4)
    chosen = set()
    conflicts = set(q.conflicts) | {(t, s) for s, t in q.conflicts}

    def fits(s, p):
        held = [t for t, i in chosen if p == i]
        total = sum(q.seconds[t] for t in held if q.week[t] == q.week[s])
        return (s, p) in q.allowed and (s, p) not in chosen and not any((s, t) in conflicts for t in held) and (
            total + q.seconds[s] <= q.people[p]["maxWeeklyMinutes"] * 60)

    for s, p in sorted(q.fixed):
        if not fits(s, p):
            return q.result("infeasible")
        chosen.add((s, p))

    def search():
        if monotonic() > deadline:
            raise TimeoutError
        best = None
        for s, row in q.shifts.items():
            need = row["capacity"] - sum(t == s for t, p in chosen)
            if not need:
                continue
            options = [p for p in q.people if fits(s, p)]
            if need < 0 or len(options) < need:
                return False
            best = min(best or (float("inf"),), (len(options)-need, s, options))
        if not best:
            return True
        _, s, options = best
        options.sort(key=lambda p: (q.pref.get((s, p)) == "avoid", q.pref.get((s, p)) != "prefer",
                                    sum(i == p for t, i in chosen)))
        for p in options:
            chosen.add((s, p))
            if search():
                return True
            chosen.remove((s, p))
        return False

    try:
        return q.result("feasible", chosen) if search() else q.result("infeasible")
    except (TimeoutError, RecursionError):
        return q.result("unknown")


def solve(q):
    if not q.fixed <= q.allowed:
        return q.result("infeasible")
    try:
        from ortools.sat.python import cp_model
    except (ImportError, OSError):
        return fallback(q)
    return optimize(q, cp_model, cp_model.CpSolver())


if __name__ == "__main__":
    try:
        print(json.dumps(solve(Problem(json.load(sys.stdin))), sort_keys=True))
    except (KeyError, ValueError, TypeError, OverflowError, AttributeError):
        print(json.dumps({"error": "invalid_problem"}), file=sys.stderr)
        sys.exit(2)
