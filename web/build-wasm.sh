#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

cargo build --locked --release --target wasm32-unknown-unknown --target-dir target --example browser
mkdir -p web/public
cp target/wasm32-unknown-unknown/release/examples/browser.wasm web/public/lianmarkup.wasm
