"""Run one session from a quiet Linux output directory. See README.md."""
import json
from pathlib import Path
import select
import signal
import subprocess
import sys
import time

from meter import Board, check_host


def save(**record):
    print(json.dumps(record, separators=(",", ":"), allow_nan=False), flush=True)


def status(msg):
    print(time.strftime("%T"), msg, file=sys.stderr, flush=True)


class Session:
    def __init__(self, mode):
        self.mode = mode
        self.smoke = mode.startswith("smoke")
        self.paced = mode[5:].startswith("p") if self.smoke else mode.startswith("p")
        self.reverse = mode.endswith("2")
        self.board = Board(15 if self.smoke or mode == "idle" else (100 if self.paced else 210))
        self.browser = None

    def send(self, job):
        self.browser.stdin.write(json.dumps(job) + "\n")
        self.browser.stdin.flush()

    def wait(self, ref, seconds, expect_reply):
        deadline = ref + seconds
        next_sample = ref + 0.125
        samples = []
        while time.monotonic() < deadline:
            ttl = max(min(next_sample, deadline)-time.monotonic(), 0)
            if expect_reply:
                if select.select([self.browser.stdout], [], [], ttl)[0]:
                    line = self.browser.stdout.readline()
                    if not line:
                        raise RuntimeError("browser exited")
                    return samples, json.loads(line)
            else:
                time.sleep(ttl)
            if time.monotonic() >= next_sample:
                samples.append(self.board.sample(ref))
                next_sample = max(next_sample+0.25, time.monotonic()+0.1)
        if expect_reply:
            raise TimeoutError("browser protocol timeout")
        return samples, {}

    def read(self, job, seconds, measure=False):
        start = time.monotonic()
        energy0 = self.board.energy() if measure else None
        if job:
            self.send(job)
        samples, data = self.wait(start, seconds, job is not None)
        energy1 = self.board.energy() if measure else None
        elapsed = time.monotonic() - start
        r = {"host": round(elapsed, 6), "sensors": samples, "data": data}
        if measure:
            r["start"], r["end"] = energy0, energy1
            r["watts"] = (energy1-energy0)/1000/elapsed
            if energy1 <= energy0:
                raise RuntimeError("counter reset")
        if job and job["job"] == "work" and data["frames"] != job["frames"]:
            raise RuntimeError("incomplete frame count")
        return r

    def idle_sweep(self):
        for spacing in (4.0, .5, .1, .05, .05, .1, .5, 4.0):
            self.read(None, 1)
            start = time.monotonic()
            energies = [self.board.energy()]
            timing = [round(1000*(time.monotonic()-start), 3)]
            readings = []
            j = 0
            next_sample = .125
            while j < round(4/spacing):
                nxt = (j+1)*spacing
                while next_sample < nxt:
                    time.sleep(max(0, start+next_sample-time.monotonic()))
                    readings.append(self.board.sample(start))
                    next_sample += .25
                time.sleep(max(0, start+nxt-time.monotonic()))
                energies.append(self.board.energy())
                timing.append(round(1000*(time.monotonic()-start), 3))
                j += 1
            watts = (energies[-1]-energies[0])/timing[-1]
            save(kind="interval", spacing=spacing, watts=watts, timing=timing,
                 energy=energies, sensors=readings)
            status(f"{spacing} s between counter queries, {watts:.3f} W")

    def idle(self, which):
        settle = self.read(None, 2 if self.smoke else 12)
        idle = self.read(None, 3 if self.smoke else 8, True)
        save(kind=which, settle=settle, idle=idle, hot=self.board.hot, resources=check_host())
        status(f"{which} {idle['watts']:.2f} W, high activity {self.board.hot:.1f} s")
        if any(s[3] > 10 or s[11] > 5 for s in idle["sensors"]):
            raise RuntimeError("GPU not quiescent")

    def test(self, block, position, code):
        if self.paced:
            warm, frames = (60, 90) if self.smoke else (240, 480)
        else:
            warm, frames = (1152, 3072) if self.smoke else (9216, 24576)
        angle = .213 + .63*block
        pre = self.read({"job":"work", "id":code, "frames":warm, "yaw":angle-.011*warm}, 8)
        trial = self.read({"job":"work", "id":code, "frames":frames, "yaw":angle}, 14, True)
        probes = None if self.paced else self.read({"job":"probe", "id":code}, 3)["data"]
        save(kind="trial", block=block, position=position, code=code, yaw=angle, warm=pre,
             trial=trial, probes=probes, hot=self.board.hot, resources=check_host())
        status(f"{block} {code} {trial['host']:.2f} s {trial['watts']:.2f} W "
               f"{(trial['end']-trial['start'])/frames:.2f} mJ "
               f"max {max(s[2] for s in trial['sensors'])} C, cumulative hot {self.board.hot:.1f} s")

    def run(self):
        save(kind="host", mode=self.mode, resources=check_host(), **self.board.info())
        pre = self.read(None, 3)
        save(kind="pre", **pre)
        if any(s[3] > 10 or s[11] > 5 or s[2] >= 60 for s in pre["sensors"]):
            raise RuntimeError("GPU not quiescent at start")
        if self.mode == "idle":
            self.idle_sweep()
            return
        work = "paced" if self.paced else "sustained"
        order = "reverse" if self.reverse else "forward"
        self.browser = subprocess.Popen(["node", str(Path(__file__).with_name("driver.mjs")), work, order], text=True,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, start_new_session=True)
        self.board.owner = self.browser.pid
        sensors, setup = self.wait(time.monotonic(), 45, True)
        save(kind="setup", sensors=sensors, **setup)
        status("quality " + json.dumps(setup["quality"]))
        for pair, diff in setup["quality"].items():
            if pair in ("AB","CD"):
                if diff["mask"] or diff["peak"] > 1:
                    raise RuntimeError(f"unmatched fused images {pair}")
            elif diff["over"] > 5120 or diff["mask"] > 512:
                raise RuntimeError("API image mismatch")
        self.idle("before")
        rows = ["ABDC", "BCAD", "CDBA", "DACB"]
        if self.reverse:
            rows.reverse()
        if self.smoke:
            rows = rows[:1]
        for block, row in enumerate(rows, 5 if self.reverse else 1):
            for position, code in enumerate(row):
                self.test(block, position, code)
        self.idle("after")
        save(kind="done", hot=self.board.hot)

    def close(self):
        try:
            if self.browser and self.browser.poll() is None:
                self.send({"job": "end"})
                try:
                    self.browser.wait(15)
                except subprocess.TimeoutExpired:
                    self.browser.send_signal(signal.SIGTERM)
                    self.browser.wait(5)
        finally:
            self.board.close()


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode not in ("idle", "smokep", "smokes", "p1", "s1", "s2", "p2"):
        raise ValueError(mode)
    session = Session(mode)
    try:
        session.run()
    finally:
        session.close()
