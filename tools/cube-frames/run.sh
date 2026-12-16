#!/bin/sh
set -eu

if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  printf '%s\n' 'Usage: sh tools/cube-frames/run.sh <aladin-lite-clone> <scratch> [output]' >&2
  exit 2
fi
tools=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$tools/../.." && pwd)
output=${3:-"$repo/public/checks/cube-frames/captures"}
export DO_NOT_TRACK=1
sh "$tools/../capture/build.sh" "$1" "$2" \
  before:eb9e826f4710a9e4a50a8c0173788b3581964016 \
  after:5ef66b2c59546ef7799d3576948e2ec65eb3fc2c \
  candidate:1a950300bd17b87dcdb42b6a5e4531c68406a5fc
node "$tools/check.mjs" "$2" "$output"
