#!/bin/sh
set -eu

checkout=$1
scratch=$2
tools=$(cd "$(dirname "$0")" && pwd)
scratch=$(mkdir -p "$scratch" && cd "$scratch" && pwd)
checkout=$(cd "$checkout" && pwd)

export CARGO_TARGET_DIR="$scratch/cargo-target"
export CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=8
export DO_NOT_TRACK=1

for spec in before:7cf8b0f0d31903c5328c44121fef901f45b1f234 after:25642c0cca0e20561df994888c55955b0188ca2c; do
  revision=${spec#*:}
  variant=${spec%:*}
  tree="$scratch/$variant/source"
  mkdir -p "$tree"
  git -C "$checkout" archive "$revision" | tar -xf - -C "$tree"
  (
    cd "$tree/src/core"
    cargo +1.99.1 clean --locked -p aladin-lite --release --target wasm32-unknown-unknown
    cargo +1.99.1 build --locked --release --target wasm32-unknown-unknown --features webgl2 -j 3
    wasm-bindgen --target web --out-name core --out-dir pkg \
      "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/aladin_lite.wasm"
    printf '{"type":"module","module":"core.js"}\n' > pkg/package.json
  )
  bun "$tools/bundle.mjs" "$tree" "$scratch/$variant/dist"
done
