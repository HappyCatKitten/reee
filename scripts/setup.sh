#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .deps
fetch() {
  local name=$1 url=$2 hash=$3
  if [[ ! -f .deps/$name.tgz ]]; then
    curl -fLsS --retry 3 "$url" -o ".deps/$name.tgz.part"
    echo "$hash  .deps/$name.tgz.part" | sha256sum -c
    mv ".deps/$name.tgz.part" ".deps/$name.tgz"
  fi
  echo "$hash  .deps/$name.tgz" | sha256sum -c
  mkdir -p ".deps/$name"
  tar xzf ".deps/$name.tgz" --strip-components=1 -C ".deps/$name"
}
fetch compiler https://github.com/oh-meh/rattle-unofficial-build/releases/download/3237c14-1/rattle-3237c14-x86_64-linux.tar.gz 4d1c2af7b9edb14b70ed5a2db8db6e2b75b8c9723425e0686201b0b14277f7ad
fetch wasm https://github.com/mikamika06/rattle-wasm/releases/download/v0.1.0/rattle-wasm-v0.1.0-x86_64-linux.tar.gz f850ab252b619847315a3323addbf1b80893e7372665dde3297132023f85b10e
echo "f33002fbf311d44a0c1d4df229dbcbed5bdb06e401a992fb12f615fdc35747e0  .deps/compiler/bin/rattle" | sha256sum -c
