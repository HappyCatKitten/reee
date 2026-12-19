#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/node_modules/.bin:$PATH"
mkdir -p build
bash scripts/setup.sh
bash scripts/compile.sh src/core/engine.rt raw.wasm
wasm2wat build/raw.wasm -o build/raw.wat
# The backend produces a command module. Expose the named kernels before
# dead-code elimination so the browser can call them on its mapped pages.
node --input-type=module <<'JS'
import fs from 'node:fs'
let wat = fs.readFileSync('build/raw.wat','utf8')
for (const name of ['prepare','world','view','perspective','box_mesh','sphere_mesh','invert']) {
  const symbol = '$engine::' + name
  if (!wat.includes('(func ' + symbol + ' ')) throw Error('Missing kernel ' + name)
  wat = wat.replace('(export "_start" (func $_start))', '(export "'+name+'" (func '+symbol+'))\n  $&')
}
fs.writeFileSync('build/exports.wat',wat.replace('(export "_start" (func $_start))',''))
JS
wat2wasm build/exports.wat -o build/exports.wasm
wasm-opt -O3 --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-multivalue build/exports.wasm -o build/scalar.wasm
# Inline small helpers after the first pass so constant array indices fold.
wasm-opt build/scalar.wasm --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-multivalue --always-inline-max-function-size=150 --inlining-optimizing -O3 -o build/engine.wasm
wat2wasm src/core/simd.wat -o build/simd-raw.wasm
wasm-opt build/simd-raw.wasm --enable-bulk-memory --enable-simd --enable-multivalue --always-inline-max-function-size=350 --inlining-optimizing -O3 -o build/simd.wasm
node -e 'const m=new WebAssembly.Module(require("fs").readFileSync("build/engine.wasm"));console.log(WebAssembly.Module.imports(m),WebAssembly.Module.exports(m))'
bash scripts/geometry.sh
