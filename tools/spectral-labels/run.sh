#!/bin/sh
set -eu

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  printf '%s\n' 'Usage: sh tools/spectral-labels/run.sh <aladin-lite-clone> <scratch> [output]' >&2
  exit 2
fi

tools=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$tools/../.." && pwd)
scratch=$2
output=${3:-"$repo/public/checks/spectral-labels/captures"}
export DO_NOT_TRACK=1
sh "$tools/../capture/build.sh" "$1" "$scratch" \
  before:eb9e826f4710a9e4a50a8c0173788b3581964016 \
  after:911620601e925b27fc72f8607cb02074da00c9a5
node "$tools/check.mjs" "$scratch" "$output"
