#!/bin/sh
set -eu

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  printf '%s\n' 'Usage: sh tools/capture/run.sh <aladin-lite-clone> <scratch> [output]' >&2
  exit 2
fi

tools=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$tools/../.." && pwd)
source=$1
scratch=$2
output=${3:-"$repo/public/checks/hips-rim/captures"}

export DO_NOT_TRACK=1
sh "$tools/build.sh" "$source" "$scratch"
python3 "$tools/fixture.py" "$scratch/fixture"
node "$tools/capture.mjs" "$scratch" "$output"
