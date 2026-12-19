#!/bin/bash
set -euo pipefail
# No network, no home directory, source and compilers read-only. Only the
# project's build directory is writable outside the temporary filesystem.
bwrap --unshare-all --die-with-parent --clearenv \
  --setenv PATH /usr/bin --setenv RATTLE_HOME /compiler \
  --ro-bind /usr /usr --symlink usr/lib /lib --symlink usr/lib64 /lib64 --symlink usr/bin /bin \
  --ro-bind "$PWD/.deps/compiler" /compiler --ro-bind "$PWD/.deps/wasm" /wasm \
  --ro-bind "$PWD/$(dirname "$1")" /src --bind "$PWD/build" /out \
  --dev /dev --proc /proc --tmpfs /tmp --chdir /out \
  /wasm/bin/rattle-wasm-build /src/"$(basename "$1")" "$2"
