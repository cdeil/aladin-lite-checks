"""Linux-only RTX board counters. No device controls, service or telemetry uploads."""
import ctypes as c
from pathlib import Path
import shutil
import time

U = c.c_uint
W = c.c_ulonglong
R = c.byref


class Proc(c.Structure):
    _fields_ = [("pid", U), ("bytes", W), ("gi", U), ("ci", U)]


class Stat(c.Structure):
    _fields_ = [("pid", U), ("stamp", W), ("sm", U), ("mem", U), ("enc", U), ("dec", U)]


class Util(c.Structure):
    _fields_ = [("gpu", U), ("mem", U)]


FIELDS = ["ms", "mW", "tempC", "gpu", "mem", "smMHz", "memMHz", "pState", "events",
          "otherMB", "ownMB", "otherSM", "ownSM", "otherCount"]


def require(code, name):
    if code != 0:
        raise RuntimeError(f"NVML {name} returned {code}")


def parent_of(pid):
    try:
        for line in Path(f"/proc/{pid}/status").read_text().splitlines():
            if line.startswith("PPid:"):
                return int(line.split()[1])
    except FileNotFoundError:
        pass
    return 0


class Board:
    def __init__(self, budget):
        self.lib = c.CDLL("libnvidia-ml.so.1")
        require(self.lib.nvmlInit_v2(), "init")
        self.handle = c.c_void_p()
        require(self.lib.nvmlDeviceGetHandleByIndex_v2(0, R(self.handle)), "handle")
        self.last = time.time_ns() // 1000
        self.owner = 0
        self.own = set()
        self.hot = 0
        self.budget = budget
        self.previous = time.monotonic()
        self.busy = False
        self.busyExternal = 0
        self.pre = self.processes()[0] // (2**20)

    def call(self, name, *args):
        return getattr(self.lib, "nvmlDeviceGet" + name)(self.handle, *args)

    def get(self, name, *args, typ=U):
        value = typ()
        require(self.call(name, *args, R(value)), name)
        return value.value

    def info(self):
        driver = c.create_string_buffer(96)
        name = c.create_string_buffer(96)
        require(self.lib.nvmlSystemGetDriverVersion(driver, len(driver)), "driver")
        require(self.call("Name", name, len(name)), "name")
        return {"driver": driver.value.decode(), "name": name.value.decode(),
                "capMW": self.get("EnforcedPowerLimit"), "fields": FIELDS,
                "otherBeforeMB": self.pre}

    def energy(self):
        return self.get("TotalEnergyConsumption", typ=W)

    def owned(self, pid):
        if not self.owner:
            return False
        origin = pid
        while pid > 1:
            if pid == self.owner or pid in self.own:
                self.own.add(origin)
                return True
            pid = parent_of(pid)
        return False

    def processes(self):
        sizes = {}
        for kind in ("Graphics", "Compute"):
            a = (Proc * 256)()
            n = U(len(a))
            require(self.call(kind+"RunningProcesses_v3", R(n), a), kind+"Processes")
            for p in a[:n.value]:
                sizes[p.pid] = max(p.bytes, sizes.get(p.pid, 0))
        mine = sum(v for pid, v in sizes.items() if self.owned(pid))
        return sum(sizes.values()) - mine, mine, len(sizes.keys() - self.own)

    def occupancy(self):
        a = (Stat * 256)()
        n = U(len(a))
        code = self.call("ProcessUtilization", a, R(n), W(self.last))
        if code == 6:  # no new active sample, common on idle desktops
            return -1, -1
        require(code, "ProcessUtilization")
        ours, others = -1, -1
        sums = {}
        for p in a[:n.value]:
            self.last = max(self.last, p.stamp)
            if self.owned(p.pid):
                ours = max(ours, p.sm)
            else:
                sums[p.stamp] = sums.get(p.stamp, 0) + p.sm
                others = max(others, sums[p.stamp])
        return others, ours

    def sample(self, ref):
        now = time.monotonic()
        power = self.get("PowerUsage")
        temp = self.get("Temperature", 0)
        util = Util()
        require(self.call("UtilizationRates", R(util)), "util")
        sm, mem = self.get("ClockInfo", 1), self.get("ClockInfo", 2)
        pstate = self.get("PerformanceState")
        events = self.get("CurrentClocksEventReasons", typ=W)
        ext, own, count = self.processes()
        other_util, own_util = self.occupancy()
        if self.busy or util.gpu > 40:
            self.hot += now - self.previous
        self.previous, self.busy = now, util.gpu > 40
        if ext // (2**20) > self.pre + 512 or other_util > 10:
            self.busyExternal += 1
        elif other_util >= 0:
            self.busyExternal = 0
        if temp >= 76 or self.hot > self.budget or self.busyExternal > 2:
            raise RuntimeError(f"guard at {temp} C, {self.hot:.1f} hot s, competing activity {self.busyExternal}")
        return [round(1000 * (now-ref)), power, temp, util.gpu, util.mem, sm, mem, pstate,
                events, ext//2**20, own//2**20, other_util, own_util, count]

    def close(self):
        require(self.lib.nvmlShutdown(), "shutdown")


def check_host():
    disk = shutil.disk_usage(".").free
    mem = int(next(line.split()[1] for line in Path("/proc/meminfo").read_text().splitlines()
                   if line.startswith("MemAvailable:"))) * 1024
    if disk < 2 * (2**30) or mem <= 4 * (2**30):
        raise RuntimeError("low disk or memory")
    used = sum(p.stat().st_size for p in Path.cwd().rglob("*")
               if not p.is_symlink() and p.is_file())
    if used > 700 * (2**20):
        raise RuntimeError("disk growth above reservation")
    return {"freeGiB": round(disk / (2**30), 1), "availGiB": round(mem / (2**30), 1),
            "folderMiB": round(used / (2**20), 1)}
