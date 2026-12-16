"""Validate the paired sessions and export a small numeric dataset."""
import json
from pathlib import Path
from statistics import mean
import sys

def validate_setup(sessions):
    if len(sessions) != 2:
        raise ValueError("expected two sessions")
    for i, records in enumerate(sessions):
        kinds = ["host", "pre", "setup", "before"] + ["trial"]*16 + ["after", "done"]
        if [r["kind"] for r in records] != kinds:
            raise ValueError("incomplete or misordered session")
        if any(records[0][key]!=sessions[0][0][key] for key in ("driver","name","capMW","fields")):
            raise ValueError("inconsistent host")
        setup = records[2]["setup"]
        if (set(setup) != {"gl","gpu"} or setup != sessions[0][2]["setup"] or
                not setup["gl"]["version"] or setup["gl"]["version"] != setup["gpu"]["version"] or
                "4060 Ti" not in setup["gl"]["info"]["renderer"] or
                setup["gpu"]["info"]["vendor"].lower() != "nvidia" or
                setup["gpu"]["info"]["isFallbackAdapter"]):
            raise ValueError("browser or hardware mismatch")
        if list(setup) != (["gpu","gl"] if i else ["gl","gpu"]):
            raise ValueError("browser launch order mismatch")
        q = records[2]["quality"]
        if set(q) != {"AB","CD","AC","BD"}:
            raise ValueError("missing image checks")
        for pair,d in q.items():
            same = pair in ("AB","CD")
            if not (3_900_000 < d["disc"] < 4_200_000 and
                    0 <= d["over"] <= d["changed"] <= 5_120_000 and
                    0 <= d["mask"] <= (0 if same else 512) and
                    0 <= d["peak"] <= (1 if same else 255) and
                    (d["peak"]>1) == (d["over"]>0) and
                    (d["peak"]>0) == (d["changed"]>0) and
                    d["over"] <= (0 if same else 5120)):
                raise ValueError(f"invalid or failed image check {pair}")


def delta(r):
    mj = r["end"] - r["start"]
    if not isinstance(mj, int) or mj <= 0 or r["host"] <= 0:
        raise ValueError("invalid energy interval")
    if abs(mj / 1000 / r["host"] - r["watts"]) >= .001:
        raise ValueError("inconsistent counter")
    return mj


def sensor(r):
    return round(mean(s[1] for s in r["sensors"] if s[0]>=1000)/1000, 3)


def session(root, paced):
    prefix = "p" if paced else "s"
    frames = 480 if paced else 24576
    runs = []
    for i in [1,2]:
        key = prefix+str(i)
        raw = [json.loads(line) for line in (root/(key+".jsonl")).read_text().splitlines()]
        if raw[0]["mode"] != key:
            raise ValueError("session identity mismatch")
        runs.append(raw)
    validate_setup(runs)
    idle = []
    trials = []
    peak = late = power_cap = samples = external = 0
    schedule = ["ABDC", "BCAD", "CDBA", "DACB"]
    for r in runs:
        for record in [r[3], r[-2]]:
            t = record["idle"]
            idle.append(dict(watts=round(delta(t)/1000/t["host"],3), sensor=sensor(t),
                             settling=max(0,max(s[11] for s in record["settle"]["sensors"]))))
        for t in r[4:20]:
            i = len(trials)
            block = i//4+1
            code = (schedule+schedule[::-1])[block-1][i%4]
            q = t["trial"]
            d = q["data"]
            if (t["code"] != code or t["block"] != block or t["position"] != i%4 or
                    d["frames"] != frames or t["yaw"] != .213+.63*block or
                    t["warm"]["data"]["frames"] != (240 if paced else 9216)):
                raise ValueError("trial metadata mismatch")
            markers = d["centres"] if paced else t["probes"]
            if len(markers) != (480 if paced else 24):
                raise ValueError("incomplete frame markers")
            if paced:
                if len(d["launchUs"]) != frames:
                    raise ValueError("incomplete launch times")
                late += sum(v - i*1e6/60 >= 1e6/60 for i,v in enumerate(d["launchUs"]))
            for sample in q["sensors"]:
                peak = max(peak,sample[2])
                samples += 1
                power_cap += bool(sample[8]&4)
                external += sample[11] > 0
            trials.append(dict(block=block,code=code,ms=round(1000*q["host"],3),
                               mj=delta(q),watts=sensor(q)))
    return dict(frames=frames,idle=idle,trials=trials,peakC=peak,late=late,
                powerCapSamples=power_cap,samples=samples,externalSamples=external)


if __name__ == "__main__":
    root = Path(sys.argv[1])
    print(json.dumps({"sustained":session(root,False),"paced":session(root,True)},
                     allow_nan=False,separators=(",",":")))
