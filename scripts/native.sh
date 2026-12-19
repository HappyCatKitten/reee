#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/native
sed '/^\/\/ Exercise each entry/,$d' src/core/engine.rt > build/native/main.rt
cat src/native/driver.rt >> build/native/main.rt
libraries=()
for crate in core os access heap global alloc std; do libraries+=("$crate=/compiler/lib/$crate.rti"); done
bwrap --unshare-all --die-with-parent --clearenv --ro-bind "$PWD/.deps/compiler" /compiler \
  --bind "$PWD/build/native" /out --dev /dev --proc /proc --tmpfs /tmp --chdir /out \
  /compiler/bin/rattle build --unproved -O3 --library-crates core,os,access,heap,global,alloc,std \
  --crate-name native --output /out/rattle "${libraries[@]}" native=/out/main.rt,core,std
gcc -O3 -Wall -Wextra src/native/driver.c src/native/world.S -o build/native/avx
node scripts/native.js
