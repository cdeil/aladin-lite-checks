#!/bin/sh
set -eu

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  printf '%s\n' 'Usage: sh tools/capture/projection-mesh.sh <aladin-lite-clone> <scratch> [output]' >&2
  exit 2
fi

tools=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$tools/../.." && pwd)
scratch=$2
output=${3:-"$repo/public/checks/projection-mesh/captures"}
export DO_NOT_TRACK=1
sh "$tools/build.sh" "$1" "$scratch" \
  before:7cf8b0f0d31903c5328c44121fef901f45b1f234 \
  after:25642c0cca0e20561df994888c55955b0188ca2c \
  candidate:f3bd15af3b9a34f9c5f83b66dc612e8918c1bd6b
python3 "$tools/fixture.py" "$scratch/fixture" --all-projections
node "$tools/projection-mesh.mjs" "$scratch" "$output"
