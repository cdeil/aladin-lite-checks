#!/bin/sh
set -eu
if [ "$#" -lt 2 ] || [ "$#" -gt 3 ]; then
  printf '%s\n' 'Usage: sh tools/pixel-rays/run.sh <aladin-lite-clone> <empty scratch> [recording.json]' >&2
  exit 2
fi
tools=$(cd "$(dirname "$0")" && pwd)
R=$(cd "$tools/../.." && pwd)
source=$(cd "$1" && pwd)
mkdir -p "$2"
I=$(cd "$2" && pwd)
out=${3:-"$R/checks/pixel-rays/recording.json"}
case "$out" in /*) ;; *) out="$PWD/$out" ;; esac
export I R DO_NOT_TRACK=1 BUN_TELEMETRY=0
export PW="$R/node_modules/playwright-core/index.mjs"
base=7cf8b0f0d31903c5328c44121fef901f45b1f234
mesh=f3bd15af3b9a34f9c5f83b66dc612e8918c1bd6b
cd "$I"
mkdir baseline tree controls
sh "$R/tools/capture/build.sh" "$source" "$I/controls" "before:$base" "candidate:$mesh"
python3 "$R/tools/capture/fixture.py" "$I/controls/fixture" --all-projections
git -C "$source" archive "$base" src/glsl | tar -xf - -C baseline
git -C "$source" archive "$base" | tar -xf - -C tree
(
  cd tree
  git apply "$tools/order-zero.patch" "$tools/pixel-rays.patch"
  cd src/core
  export CARGO_TARGET_DIR="$I/controls/cargo-target"
  export CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=8
  cargo +1.99.1 clean --locked -p aladin-lite -p al-core -p al-api --release --target wasm32-unknown-unknown
  cargo +1.99.1 build --locked --release --target wasm32-unknown-unknown --features webgl2 -j 3
  wasm-bindgen --target web --out-name core --out-dir pkg \
    "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/aladin_lite.wasm"
  printf '{"type":"module","module":"core.js"}\n' > pkg/package.json
)
bun "$R/tools/capture/bundle.mjs" "$I/tree" "$I/tree/dist"
node "$tools/measure.mjs" chromium profile
for code in AIT MOL SIN ZEA MER TAN STG
do
  node "$tools/measure.mjs" chromium allpixels "$code"
  node "$tools/viewer.mjs" "$code"
done
node "$tools/record.mjs" "$out"
