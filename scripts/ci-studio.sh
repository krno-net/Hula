#!/usr/bin/env bash
# Verify each Linux archive before extracting any executables into runner storage.
set -euo pipefail

tools=$(mktemp -d "${RUNNER_TEMP:?}/hula-studio.XXXXXXXX")
fetch() {
  local name=$1 url=$2 digest=$3
  curl --proto '=https' --proto-redir '=https' --fail --silent --show-error --location \
    --retry 2 --max-time 60 "$url" --output "$tools/$name.zip"
  printf '%s  %s\n' "$digest" "$tools/$name.zip" | sha256sum --check
}

fetch luau https://github.com/luau-lang/luau/releases/download/0.751/luau-ubuntu.zip \
  5078ded062b0fbc9a9250974b4bcaa6cd10886c24ca4cefa75ef6ab6bd4af1e9
fetch rojo https://github.com/rojo-rbx/rojo/releases/download/v7.7.1/rojo-7.7.1-linux-x86_64.zip \
  00feb4fa0829a1dd72b49df2639da519a352bfe13cadcd83969e2ba2bb5693c4

unzip -q "$tools/luau.zip" luau luau-compile -d "$tools"
unzip -q "$tools/rojo.zip" rojo -d "$tools"
chmod +x "$tools/luau" "$tools/luau-compile" "$tools/rojo"
PATH="$tools:$PATH" pnpm check:studio
