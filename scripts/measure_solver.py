import json
import platform
import sys

import ortools
from ortools.sat.python import cp_model

from rota_solver import Problem, optimize


def measure(problem: Problem) -> dict:
    solver = cp_model.CpSolver()
    result = optimize(problem, cp_model, solver)
    report = {
        "result": result,
        "python": platform.python_version(),
        "platform": platform.system(),
        "ortools": ortools.__version__,
        "workers": solver.parameters.num_search_workers,
        "solveMs": solver.wall_time * 1000,
    }
    if result["status"] in ("optimal", "feasible"):
        report.update(objective=solver.objective_value, lowerBound=solver.best_objective_bound)
    return report


if __name__ == "__main__":
    print(json.dumps(measure(Problem(json.load(sys.stdin)))))
