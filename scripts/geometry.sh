#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/node_modules/.bin:$PATH"
bash scripts/compile.sh src/core/geometry.rt geometry-raw.wasm
wasm2wat build/geometry-raw.wasm -o build/geometry-raw.wat
node --input-type=module <<'JS'
import fs from 'node:fs'
const wat=fs.readFileSync('build/geometry-raw.wat','utf8')
const names=['transform','bounds','normals']
const exports=names.map(name=>'(export "'+name+'" (func $geometry::'+name+'))')
fs.writeFileSync('build/geometry-exports.wat',wat.replace('(export "_start" (func $_start))',()=>exports.join('\n')))
JS
wat2wasm build/geometry-exports.wat -o build/geometry-exports.wasm
wasm-opt -O3 --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-multivalue --always-inline-max-function-size=350 --inlining-optimizing build/geometry-exports.wasm -o build/geometry.wasm
