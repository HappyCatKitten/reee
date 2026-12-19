import fs from 'node:fs'
import assert from 'node:assert/strict'
import { stats } from '../src/benchmark.js'
import { names, comparison, timeSavings } from '../src/variants.js'
const results = JSON.parse(fs.readFileSync('docs/results.json'))
const native = JSON.parse(fs.readFileSync('docs/native.json'))
const rows = []
const add = (s) => rows.push(s)
const num = (x) => (x < 0.001 ? '&lt;0.001' : x.toFixed(3))
const total = results.flatMap((r) => r.checks)
const exact = total.filter((c) => c.meanAbsoluteError === 0).length
const r = results.find((r) => r.count === 1536)
const change = (key, ref, metric = 'frame') =>
  comparison(r.samples[key][metric].median, r.samples[ref][metric].median)
add('# Reee 0.4 · Results on ' + r.recorded.slice(0, 10))
add(
  'Reee GPU completed the 1,536-mesh frame **' +
    change('gpu', 'mvp') +
    ' than the original MVP** and **' +
    change('gpu', 'three') +
    ' than Three.js**. Reee GPU issued two draws. Three.js and the MVP issued 1,536. All three submitted 178,176 triangles. The baseline was rerun alongside the new builds.'
)
add(
  'Percentages measure the change in elapsed time, calculated as 100 × (baseline time − engine time) / baseline time. Positive savings are labelled faster. All percentages use unrounded samples. A 50% reduction in time doubles throughput.'
)
add('## Full API and geometry')
const api = JSON.parse(fs.readFileSync('docs/api-benchmark.json'))
const apiTable = [
  '| Workload | Reee median ms | Three.js median ms | Reee vs Three.js | Reee P95 ms | Three.js P95 ms |',
  '|:---|---:|---:|---:|---:|---:|'
]
for (const [id, title] of Object.entries({
  transform: 'Rotate geometry',
  bounds: 'Compute bounds',
  normals: 'Rebuild vertex normals',
  normalize: 'Normalize normals',
  frame: 'Trefoil frame, two-engine run'
})) {
  const row = api.tests[id]
  for (const key of ['reee', 'three']) {
    const raw = stats(api.trials.flatMap((t) => t.rows[id][key]))
    assert.equal(raw.median, row[key].median)
    assert.equal(raw.p95, row[key].p95)
  }
  assert.equal(row.delta, comparison(row.reee.median, row.three.median))
  apiTable.push(
    '| ' +
      [
        title,
        num(row.reee.median),
        num(row.three.median),
        row.delta,
        num(row.reee.p95),
        num(row.three.p95)
      ].join(' | ') +
      ' |'
  )
}
add(apiTable.join('\n'))
add(
  'The full API uses r187 plus Rattle geometry kernels. This separate two-engine run uses identical API calls on a 256 × 256 segment sphere with 66,049 vertices. Each trial discards 16 calls per operation and engine, then alternates ten blocks of six measured calls. All position and normal elements and computed bounds matched after each trial. The frame row uses the same 1,536-mesh trefoil, 24 warm-up frames and 40 measured frames per trial and engine. This scene does little bulk geometry work while rendering. Its small timing differences fall within ordinary run variation. See [the two-engine samples](api-benchmark.json).'
)
add('## Full frames')
const table = [
  '| Meshes | Engine | Median ms | P95 ms | vs Three.js median | vs MVP median |',
  '|---:|:---|---:|---:|---:|---:|'
]
for (const result of results) {
  assert.deepEqual(result.timeSavedPercent, timeSavings(result.samples))
  for (const [k, s] of Object.entries(result.samples)) {
    for (const v of Object.values(s)) {
      const raw = stats(v.values)
      assert.equal(v.median, raw.median)
      assert.equal(v.p95, raw.p95)
    }
    const compare = (ref) =>
      k === ref ? 'Baseline' : comparison(s.frame.median, result.samples[ref].frame.median)
    table.push(
      '| ' +
        [
          result.count,
          names[k],
          num(s.frame.median),
          num(s.frame.p95),
          compare('three'),
          compare('mvp')
        ].join(' | ') +
        ' |'
    )
  }
}
add(table.join('\n'))
add(
  'Batched SIMD uploads transforms and tints each frame. Reee GPU stores motion parameters on the device and evaluates transforms in the vertex shader. Both use two instanced draws. The other five modes use one draw per mesh. The frame comparison therefore includes differences in draw strategy.'
)
add('## One draw per engine')
const scale = JSON.parse(fs.readFileSync('docs/scale.json'))
const rowsScale = [
  '| Cubes | Reee GPU ms | Three CPU ms | vs CPU | Three GPU ms | vs GPU | Reee P95 ms |',
  '|---:|---:|---:|---:|---:|---:|---:|'
]
for (const row of scale.rows) {
  for (const key of ['reee', 'three', 'shader']) {
    for (const m of ['submit', 'frame']) {
      const data = row[key][m]
      assert.equal(data.values.length, 108)
      const recomputed = stats(data.values)
      assert.equal(recomputed.median, data.median)
      assert.equal(recomputed.p95, data.p95)
      if (key !== 'reee') assert.equal(row.delta[key][m], comparison(row.reee[m].median, data.median))
    }
  }
  rowsScale.push(
    '| ' +
      [
        row.count,
        num(row.reee.frame.median),
        num(row.three.frame.median),
        row.delta.three.frame,
        num(row.shader.frame.median),
        row.delta.shader.frame,
        num(row.reee.frame.p95)
      ].join(' | ') +
      ' |'
  )
}
add(rowsScale.join('\n'))
add(
  'The scale test uses a grid of spinning cubes with one indexed draw, twelve triangles per cube, a solid fragment shader and no culling. Three CPU uses Three.js InstancedMesh and writes only the four changing entries of each matrix into a dynamic array. Three GPU uses InstancedMesh with static matrices and a custom shader fed by two motion attributes per instance. Reee uses InstanceField with compact descriptors. All three draw with WebGL 2. A custom packed Three.js geometry could change the result.'
)
add(
  'Each size has three trials with 12 warm-up frames and six blocks of six measured frames per engine. Order rotates and then reverses. Frame times include one-pixel readback. The submit samples stop immediately after render returns. Both metrics exclude setup. The harness compares both GPU variants with the CPU reference at three times per trial. Across ' +
    scale.rows.flatMap((x) => x.checks).length +
    ' comparisons, at most ' +
    Math.max(...scale.rows.flatMap((x) => x.checks.map((c) => c.changed))) +
    ' pixel exceeded the two-level channel tolerance per image. See [samples and per-trial medians](scale.json).'
)
add('## Where assembly helped')
add(
  '**Browser.** Reee SIMD uses hand-written WebAssembly for world propagation, model-view matrices and normal matrices. At 1,536 meshes it was **' +
    change('simd', 'rattle', 'update') +
    '** on transform updates and **' +
    change('simd', 'rattle') +
    '** on full frames versus the optimized scalar build. Trial variability can be larger than the difference. Improving one CPU operation cannot guarantee the same gain once GPU work and synchronization are included.'
)
add(
  '**Native Linux.** On the same ' +
    native.nodes +
    ' nodes, native Rattle O3 took ' +
    (native.rattle.median * 1000).toFixed(2) +
    ' µs and hand-written x86-64 AVX took ' +
    (native.avx.median * 1000).toFixed(2) +
    ' µs per world propagation pass. Assembly was **' +
    comparison(native.avx.median, native.rattle.median) +
    '** (' +
    (native.rattle.median / native.avx.median).toFixed(2) +
    '× the throughput). The test excludes local composition, JS, rendering and readback. The browser does not run the native code.'
)
add(
  'Both native programs start from identical double-precision local matrices at 1.3 seconds and mark the root dirty for every pass. Four alternating runs on logical CPU ' +
    native.logicalCPU +
    ' each discard five warm-up batches and measure 20 batches of 256 passes. The complete matrix and state outputs matched byte for byte. World matrices also matched Three.js within 1e-10. See [native samples](native.json).'
)
add('## Detailed timings')
for (const x of results) {
  const detail = [
    '| ' +
      x.count +
      ' meshes | Creation ms | Update ms | Update vs Three.js | Frame medians by trial, ms |',
    '|:---|---:|---:|:---|:---|'
  ]
  for (const [k, s] of Object.entries(x.samples)) {
    detail.push(
      '| ' +
        [
          names[k],
          num(s.create.median),
          num(s.update.median),
          k === 'three' ? 'Baseline' : comparison(s.update.median, x.samples.three.update.median),
          s.frame.trialMedians.map(num).join(' / ')
        ].join(' | ') +
        ' |'
    )
  }
  add(detail.join('\n'))
}
add('## How to read the results')
add(
  'Measured on ' +
    r.cpu +
    ' under Linux in headless Chrome ' +
    r.browser +
    ' with ' +
    r.gpu +
    '. The common scene code uses the same fixed animation times, camera, lighting expressions and geometry. WebGL 2 at 640 × 480 with antialiasing and frustum culling disabled. The measurements apply to the tested workloads and device.'
)
add(
  'Three trials per size, each in a fresh page. The size order rotates. Each trial warms up for 24 frames, then rotates all seven engines over fourteen blocks of ten frames so each position occurs twice. Medians and nearest-rank P95 pool samples across trials. Each engine has 420 measured frames per size. Differences smaller than run-to-run variation are inconclusive, particularly at low object counts.'
)
add(
  'Creation times cover 84 constructions per size, including initial animation but excluding module loading, GPU upload and shader compilation. Ordinary meshes bind their matrix views on first update. GPU mode also builds static anchor matrices at construction. Creation cost alone does not measure time to first frame. SIMD and scalar share creation code.'
)
add(
  'CPU update timings include animation plus scene and camera world updates. Reee GPU defers per-instance math to the vertex shader, so only full frames include this cost. Each sample averages 12 successive updates. Full frames include animation, transform updates, drawing and one-pixel synchronous readback. Display refresh is excluded. Do not add the two timings together.'
)
add(
  exact +
    ' of ' +
    total.length +
    ' full-frame comparisons with Three.js were byte-identical across four timestamps per variant, trial and size. The harness also checks non-empty output, draw and triangle counts and WebGL errors. For driver variability it allows up to 0.5% of pixels with any channel off by more than two levels. Only zero total error receives an exact-match badge.'
)
add(
  'See [raw timings and percentage comparisons](results.json) for all samples. The offline viewer reruns one trial at a time. Timer precision, browser, GPU and background load can change results.'
)
fs.writeFileSync('docs/BENCHMARK.md', rows.join('\n\n') + '\n')
console.log(table.join('\n'))
