#!/bin/bash
set -euo pipefail

src=$(cd "$(dirname "$0")" && pwd)
out=${1:?Specify an output directory}
mode=${2:?Choose idle, smokep, smokes, p1, s1, s2 or p2}
case "$mode" in idle|smokep|smokes|p1|s1|s2|p2) ;; *) exit 2 ;; esac
mkdir -p "$out/tmp"
cd "$out"
export TMPDIR="$PWD/tmp"
# Avoid overlapping benchmark sessions in the same results directory.
exec 9>.lock
flock -n 9
set -C
python3 -B "$src/measure.py" "$mode" > "$mode.jsonl"
