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

shift 2
if [ "$#" -eq 0 ]; then
  set -- before:7cf8b0f0d31903c5328c44121fef901f45b1f234 after:25642c0cca0e20561df994888c55955b0188ca2c
fi
for spec do
  revision=${spec#*:}
  variant=${spec%:*}
  case "$variant" in before|after|candidate) ;; *) exit 2 ;; esac
  test "$(git -C "$checkout" rev-parse --verify "$revision^{commit}")" = "$revision"
  tree="$scratch/$variant/source-$revision"
  mkdir -p "$tree"
  git -C "$checkout" archive "$revision" > "$scratch/source.tar"
  tar -xmf "$scratch/source.tar" -C "$tree"
  (
    cd "$tree/src/core"
    # Archives can share version numbers and have older mtimes than a previous build.
    # Rebuild all local packages while reusing only third-party dependencies.
    cargo +1.99.1 clean --locked -p aladin-lite -p al-core -p al-api \
      --release --target wasm32-unknown-unknown
    cargo +1.99.1 build --locked --release --target wasm32-unknown-unknown --features webgl2 -j 3
    wasm-bindgen --target web --out-name core --out-dir pkg \
      "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/aladin_lite.wasm"
    printf '{"type":"module","module":"core.js"}\n' > pkg/package.json
  )
  bun "$tools/bundle.mjs" "$tree" "$scratch/$variant/dist"
  printf '%s\n' "$revision" > "$scratch/$variant/revision"
done
