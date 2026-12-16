# Board energy for four aligned layers

This Linux companion measures a single **RTX 4060 Ti** in a stock 165 W
configuration. It uses driver 615.78.08 and the same sandboxed Chromium as
the [timing check](../README.md). It requires NVIDIA Management Library
(NVML) access through the normal unprivileged driver. The renderer and GPU 0
must be the same board. No power, frequency or driver settings are changed.

## Inspect the 64 intervals

The [numeric data](../../../public/checks/render-cost/energy.json) has
separate sustained and paced records. Each contains eight blocks, each
block four trials. A and B are WebGL2 four and one draws. C and D are
WebGPU four and one draws. All runs use the same shared Hammer–Aitoff
mesh, nearest sampling and four aligned, opaque maps at 3200 × 1600.

The following calculation uses the saved intervals alone. It divides
the integer counter deltas directly because frame counts match within a
workload. The log-scale Student interval with seven degrees of freedom
is descriptive. Eight blocks in two browser launches share a board and
are not independent machines.

```sh
python3 - <<'PY'
import json, math, statistics as s
from pathlib import Path
data = json.loads(Path("public/checks/render-cost/energy.json").read_text())
for name, record in data.items():
    by = {k: [r["mj"] for r in record["trials"] if r["code"] == k] for k in "ABCD"}
    for k in by:
        print(name, k, s.median(by[k])/record["frames"], "gross mJ/frame")
    for a, b in ["BA", "DC", "CA", "DB"]:
        ratios = [x/y for x, y in zip(by[a], by[b], strict=True)]
        assert len(ratios) == 8
        logs = list(map(math.log, ratios))
        mid = s.mean(logs)
        d = 2.365 * s.stdev(logs) / math.sqrt(8)
        print(name, a+b, s.median(ratios), [math.exp(mid+t) for t in (-d, 0, d)])
PY
```

Each `mj` is the difference of two [NVML cumulative energy readings](https://docs.nvidia.com/deploy/nvml-api/latest/api/group__nvmlDeviceQueries.html).
It includes idle board demand, driver overhead and command dispatch.
`ms` measures the host interval including synchronization and the
browser command round trip. `watts` averages power telemetry after the
first second, allowing the sensor's moving average to settle. The power
estimate checks the counter on the same board. It provides no independent
external calibration. Wall power, CPU and display energy are unmeasured.

## What was observed

* At sustained load, one draw used less measured energy per completed frame
  in every matched block. The paired geometric ratios were 0.636
  [0.630, 0.641] on WebGL2 and 0.621 [0.606, 0.637] on WebGPU. The
  software power cap was active on **all 508 four-draw samples**. The
  374 single-draw samples showed the separate reliability clock ceiling.
  These [boost-policy events](https://docs.nvidia.com/deploy/nvml-api/latest/api/group__nvmlClocksEventReasons.html)
  constrain the result to this policy. No thermal slowdown was recorded.
* At 60 scheduled submissions per second, the median paired ratios were
  1.015 and 1.014. One idle check failed. The second launch had one 4%
  external activity sample during settling. The initial idle interval
  retained elevated clocks briefly. Its counter and sampled power disagreed
  by 12.6%, and measured idle power changed from 15.01 W to 13.18 W.
  The cause is uncertain. No external activity was reported during scored
  rendering. Sampling cannot rule out short events. CPU load varied.
* Interpret all comparisons as observations. The directional rule required
  eight strict paired signs, both launches agreeing, at least 5% median
  reduction, an interval excluding equality and a matching direction in
  the sampled power × elapsed check. Power caps, thermal flags, substantial
  external activity, missed cadence, a failed idle control or systematic
  drift prevent a general claim. None of the eight comparisons passed all
  criteria. No observations were discarded.

The longest batch here differs from the shorter randomized timing
sessions. One interval repeats a single workload under sustained load.
Do not combine a wall time from one study with watts from the other.

## Run locally

Use Linux with Python 3.11+, Node.js 26, `flock`, and the hardware and
dependencies above. Check the standard browser sandbox works and close
competing GPU loads. Use a fresh output directory and keep it outside
the checkout. Run one command at a time from the repository root.

```sh
out="$HOME/data/aladin-lite-checks/tasks/energy"
bash tools/bench/energy/run.sh "$out" idle
bash tools/bench/energy/run.sh "$out" smokep
bash tools/bench/energy/run.sh "$out" smokes
```

The no-browser idle control checks meter cadence. Four-second idle
windows with endpoint-only readings gave 13.11 and 13.01 W. Querying
cumulative energy every 50 ms during the same duration instead returned
1.28 and 0.60 W despite steady power telemetry near 13.3 W. This
unresolved behavior is why the main trials use endpoints only.
The two short smoke checks cover the renderer and guards and are excluded
from primary measurements. Inspect temperatures and load before proceeding.

```sh
for mode in p1 s1 s2 p2; do
  bash tools/bench/energy/run.sh "$out" "$mode" || break
done
python3 -B tools/bench/energy/export.py "$out" > "$out/energy.json"
```

Each launch retains two browsers, only one active at a time. The second
launch of each workload reverses the order of browser startup and block
rows. The order ABDC, BCAD, CDBA, DACB balances ordinal positions and
within-block transitions. The starting angle changes by block.

* Sustained rendering warms 9,216 frames and measures 24,576, with
  synchronization after each batch of 24 distinct output targets. All 24
  final center samples are checked outside the interval.
* Paced rendering warms 240 frames and measures 480 on an absolute
  60 Hz schedule. Each frame leaves a center marker on the GPU before the
  output texture is reused. WebGL2 copies a texel and flushes. WebGPU
  copies one texel within the command submission. The last step reads the
  entire marker strip back once. This adds a copy to both paths. It checks
  completion at the end, not the presentation of individual frames. The
  driver adds this instrumentation to the served JavaScript in memory.
  All 15,360 markers were present. No launch was a full period late.
* Before each session, a full image at yaw 0.417 rad must agree within
  one RGB code for fusion with identical alpha masks. Across APIs, no more
  than 0.1% of pixels may differ by more than one RGB code and no more than
  0.01% in alpha. The collected images met the stricter fusion rule across
  APIs as well. The collector checks every retained marker's opacity.

The harness samples power, clocks, activity and temperature every 250 ms.
Before and after rendering it waits 12 seconds then measures 8 seconds of
idle operation. Check mean power and SM clocks for first/second-half
changes above 10% and compare watts from the counter vs the averaged
power sensor at a 5% threshold. More than two of eight such flagged
active trials per condition fails consistency. Idle before/after drift
above 10% or a sensor mismatch above 5% fails the baseline check.
The guard stops at 76 °C or on sustained competing GPU activity. Budgets
above 40% busy are 210 seconds per sustained run and 100 seconds per
paced run. An aborted session needs separate review. Keep raw local
records separate from the public numeric export.
