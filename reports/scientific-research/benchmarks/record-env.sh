#!/usr/bin/env bash
# Record the benchmark environment per 06-methodology-and-experiments.md §2.3.
set -euo pipefail
OUT="$(dirname "$0")/results/env.json"
mkdir -p "$(dirname "$0")/results"
python3 - "$OUT" <<'PYEOF'
import json, os, platform, subprocess, sys, time

def sh(cmd):
    try:
        return subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=10).stdout.strip()
    except Exception as e:
        return f"error: {e}"

meminfo = {}
for line in open("/proc/meminfo"):
    k, _, v = line.partition(":")
    meminfo[k.strip()] = v.strip()

loadavg = open("/proc/loadavg").read().split()
env = {
    "recorded_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    "hostname": platform.node(),
    "kernel": platform.release(),
    "distro": sh("cat /etc/os-release 2>/dev/null | grep PRETTY_NAME | cut -d'\"' -f2"),
    "cpu_model": sh("grep -m1 'model name' /proc/cpuinfo | cut -d':' -f2 | sed 's/^ //'"),
    "cpu_cores_logical": os.cpu_count(),
    "cpu_mhz_max_khz": sh("grep -m1 'cpu MHz' /proc/cpuinfo"),
    "mem_total_mb": round(int(meminfo.get("MemTotal", "0 kB").split()[0]) / 1024),
    "mem_available_mb": round(int(meminfo.get("MemAvailable", meminfo.get("MemFree", "0 kB")).split()[0]) / 1024),
    "swap_total_mb": round(int(meminfo.get("SwapTotal", "0 kB").split()[0]) / 1024),
    "load_1_5_15": [float(loadavg[0]), float(loadavg[1]), float(loadavg[2])],
    "root_fs": sh("findmnt -no SOURCE,FSTYPE / 2>/dev/null"),
    "storage_rotational": sh("lsblk -ndo ROTA $(findmnt -no SOURCE / | sed 's/[0-9]*$//' | sed 's|/dev/||') 2>/dev/null"),
    "thermal_zone": sh("cat /sys/class/thermal/thermal_zone*/temp 2>/dev/null | head -1"),
    "power_profile": sh("cat /sys/class/power_supply/BAT0/status 2>/dev/null; echo"),
    "node_version": sh("node --version 2>/dev/null"),
    "bun_version": sh("/home/ababado/.bun/bin/bun --version 2>/dev/null || bun --version 2>/dev/null"),
    "python_version": platform.python_version(),
    "reportlab_version": sh("python3 -c 'import reportlab; print(reportlab.Version)' 2>/dev/null"),
    "matplotlib_version": sh("python3 -c 'import matplotlib; print(matplotlib.__version__)' 2>/dev/null"),
    "voice_gateway_healthz": sh("curl -s -m 3 http://127.0.0.1:4747/healthz 2>/dev/null; echo"),
    "commit": sh("git rev-parse --short HEAD 2>/dev/null"),
    "branch": sh("git rev-parse --abbrev-ref HEAD 2>/dev/null"),
}
with open(sys.argv[1], "w") as f:
    json.dump(env, f, indent=2)
print(json.dumps(env, indent=2))
PYEOF
