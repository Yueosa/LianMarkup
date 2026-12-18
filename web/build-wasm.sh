#!/usr/bin/env bash
# 构建 LianMarkup 浏览器 WASM 解析器，并组装零 Node.js 纯静态输出目录 web/dist/。
set -euo pipefail

readonly ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
readonly DIST="$ROOT/web/dist"

cd -- "$ROOT"
cargo build --locked --release --target wasm32-unknown-unknown --target-dir target --example browser

rm -rf -- "$DIST"
mkdir -p -- "$DIST"
cp "$ROOT/web/index.html" "$ROOT/web/main.js" "$ROOT/web/render.js" "$ROOT/web/article.js" "$ROOT/web/reader.js" "$ROOT/web/scroll-sync.js" "$ROOT/web/export.js" "$ROOT/web/style.css" "$DIST/"
cp "$ROOT/examples/first-post.ly" "$DIST/first-post.ly"
cp "$ROOT/target/wasm32-unknown-unknown/release/examples/browser.wasm" "$DIST/lianmarkup.wasm"
cp -r "$ROOT/shared" "$DIST/shared"
cp -r "$ROOT/vendor" "$DIST/vendor"

printf 'LianMarkup 静态产物已就绪：%s\n' "$DIST"
