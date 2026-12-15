#!/bin/sh
set -eu
if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  printf '%s\n' 'Usage: sh tools/tile-fallback/run.sh <aladin-lite-clone> <scratch> [output]' >&2
  exit 2
fi
tools=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$tools/../.." && pwd)
scratch=$2
output=${3:-"$repo/public/checks/tile-fallback/captures"}
export DO_NOT_TRACK=1
sh "$tools/../capture/build.sh" "$1" "$scratch" \
  before:ed7a7895be3a907858aa78fc871682c1b5e013e3 \
  after:985a615def2fb5619e724e7bef483a3ee1e5f659 \
  candidate:7cf8b0f0d31903c5328c44121fef901f45b1f234
node "$tools/check.mjs" "$scratch" "$output"
