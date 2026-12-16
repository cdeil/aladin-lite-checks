#!/bin/sh
set -eu
tools=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$1" && pwd)
mkdir -p "$2"
cd "$2"
export CARGO_TARGET_DIR="$PWD/target" DO_NOT_TRACK=1 BUN_TELEMETRY=0
export CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=8
develop=7cf8b0f0d31903c5328c44121fef901f45b1f234
snapshot() {
    tree=$1
    commit=$2
    bundle=$3
    mkdir "$tree"
    git -C "$repo" archive "$commit" | tar -xmf - -C "$tree"
    if test -n "${4:-}"; then (cd "$tree" && git apply "$tools/$4.patch"); fi
    (
        cd "$tree/src/core"
        cargo +1.99.1 clean --locked -p aladin-lite -p al-core -p al-api --release
        cargo +1.99.1 test --locked --release --features webgl2 -j 3
        cargo +1.99.1 clean --locked -p aladin-lite -p al-core -p al-api --release --target wasm32-unknown-unknown
        cargo +1.99.1 build --locked --release --target wasm32-unknown-unknown --features webgl2 -j 3
        wasm-bindgen --target web --out-name core --out-dir pkg \
            "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/aladin_lite.wasm"
        printf '{"type":"module","module":"core.js"}\n' > pkg/package.json
    )
    bun "$tools/../capture/bundle.mjs" "$tree" "$tree/dist"
    cp "$tree/dist/aladin.js" "$bundle.js"
}
snapshot main "$develop" develop
snapshot stable "$develop" stable grid-zoom
