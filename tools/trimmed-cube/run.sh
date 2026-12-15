#!/bin/sh
set -eu

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  printf '%s\n' 'Usage: sh tools/trimmed-cube/run.sh <aladin-lite-clone> <scratch> [output]' >&2
  exit 2
fi

tools=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$tools/../.." && pwd)
scratch=$2
output=${3:-"$repo/public/checks/trimmed-cube/captures"}
export DO_NOT_TRACK=1
sh "$tools/../capture/build.sh" "$1" "$scratch" \
  before:7cf8b0f0d31903c5328c44121fef901f45b1f234 \
  after:c13366aaf2df78a853bc2f0d64adf69198dab396
node "$tools/check.mjs" "$scratch" "$output"
