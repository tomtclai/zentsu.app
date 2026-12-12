#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
MANIFEST="$SCRIPT_DIR/site-validate/Cargo.toml"
CACHE_ROOT="${XDG_CACHE_HOME:-$HOME/.cache}/zentsu-site"
TARGET_DIR="$CACHE_ROOT/target"
BIN="$CACHE_ROOT/bin/site-validate"

needs_build() {
  [ -x "$BIN" ] || return 0
  local newer
  newer="$(find "$SCRIPT_DIR/site-validate/src" "$MANIFEST" "$SCRIPT_DIR/site-validate/Cargo.lock" \
    -newer "$BIN" -print -quit 2>/dev/null || true)"
  [ -n "$newer" ]
}

if needs_build; then
  mkdir -p "$CACHE_ROOT/bin" "$TARGET_DIR"
  CARGO_TARGET_DIR="$TARGET_DIR" cargo build --locked --release --quiet --manifest-path "$MANIFEST"
  cp "$TARGET_DIR/release/site-validate" "$BIN.tmp"
  chmod 755 "$BIN.tmp"
  mv -f "$BIN.tmp" "$BIN"
fi

exec "$BIN" "$@"
