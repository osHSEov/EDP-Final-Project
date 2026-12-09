"""Rebuild the observatory's public plot data with the final project's Python environment."""
from pathlib import Path
import ast
import json
import os

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(__file__).resolve().parent / "dist"
os.chdir(ROOT)
cells = ["".join(c["source"]) for c in json.loads((ROOT / "final_project.ipynb").read_text())["cells"]
         if c["cell_type"] == "code"]

# Run the three setup/model/filter cells from the assignment. Select by content so
# editing the presentation or inserting markdown has no effect on the export.
scope = {}
for signature in ('directory = next(', 'class Dynamic_System:', 'def run_filter('):
    source, = [c for c in cells if signature in c]
    exec(compile(source, "final_project.ipynb", "exec"), scope)
for name in ("simulate_encounters", "score"):
    src, = [c for c in cells if f"def {name}(" in c]
    fn, = [n for n in ast.parse(src).body if getattr(n, "name", None) == name]
    exec(compile(ast.Module(body=[fn], type_ignores=[]), "final_project.ipynb", "exec"), scope)

def values(arr, decimals=3):
    return np.asarray(arr).round(decimals).tolist()

def main():
    tracks, model = scope["tracks"], scope["model"]
    n, lead = scope["N"], scope["LEAD"]
    result = {"cutoff": n, "lead": lead, "draws": 30000, "sensors": {}, "scores":[]}
    radii = np.arange(0, 50.25, .25)
    for i, method in enumerate(("GPS","RADAR","EKF")):
        tau, miss, midpoint = scope["mean_encounter"](method)
        group = {"tau": tau, "miss": miss, "mid": values(midpoint), "tracks":{}}
        for v in ("A","B"):
            tr = tracks[method,v]
            X, P = list(tr["X"]), list(tr["P"])
            for _ in range(10):  # extra seconds to see the vehicles move apart
                X.append(model.F @ X[-1])
                P.append(model.F @ P[-1] @ model.F.T + model.Q)
            cov = np.asarray(P)[:, [0,0,2], [0,2,2]]
            group["tracks"][v] = {"xy":values(np.asarray(X)[:,[0,2]]), "cov":values(cov,5),
                                   "fix":values(tr["xy"])}
            score = scope["score"](method,v)
            result["scores"].append({"method":method, "v":v, "model":float(scope["position_rms"](tr["P"][-1])),
                                     "observed":score[2], "nis":score[3]})
        if method != "EKF":
            sim = scope["simulate_encounters"](method, 20261211+i)
            group["risk"] = {k: values(np.searchsorted(np.sort(sim[k]), radii, side="right") / result["draws"],6)
                             for k in ("at50","miss")}
            group["quantiles"] = {k: values(np.quantile(x,[.025,.5,.975])) for k,x in sim.items()}
            # Explicit overflow bin on right and top. All 30,000 draws enter the plot.
            tx, dy = np.linspace(46,54,65), np.linspace(0,50,51)
            times = np.clip(sim["lead"],tx[0],tx[-1])
            gaps = np.minimum(sim["miss"],dy[-1])
            group["density"] = np.histogram2d(gaps,times,bins=(dy,tx))[0].astype(int).tolist()
            assert np.sum(group["density"]) == result["draws"]
            result["sensors"][method] = group
    result["normals"] = values(np.random.default_rng(42).standard_normal((420,2)))
    (OUT / "mission.json").write_text(json.dumps(result,allow_nan=False,separators=(",",":"))+"\n")

if __name__ == "__main__":
    main()
