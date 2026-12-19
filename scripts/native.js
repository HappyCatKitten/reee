import { makeScene } from '../src/scene.js'
import { spawnSync } from 'node:child_process'
import * as T from 'three'
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
import { stats } from '../src/benchmark.js'

// Freeze local matrices from the identical 1536-mesh scene. Only world
// propagation is timed. Re-dirty the root on every pass for all variants.
const { scene, animate } = makeScene(T, 1536)
animate(1.3)
scene.updateMatrixWorld(true)
const nodes = []
scene.traverse((o) => nodes.push(o))
const n = nodes.length
assert.equal(n, 2562)
const state = new Uint32Array(3 * n),
  matrices = new Float64Array(32 * n)
nodes.forEach((o, i) => {
  state[3 * i] = i === 0 ? 0 : nodes.indexOf(o.parent)
  assert(i === 0 || state[3 * i] < i)
  matrices.set(o.matrix.elements, 32 * i)
})
const input = Buffer.concat([Buffer.from(state.buffer), Buffer.from(matrices.buffer)])
const samples = { rattle: [], avx: [] }
const cpu = fs.readFileSync('/proc/self/status', 'utf8').match(/^Cpus_allowed_list:\s*(\d+)/m)[1]
let reference
for (let run = 0; run < 4; run++) {
  for (const key of run % 2 ? ['avx', 'rattle'] : ['rattle', 'avx']) {
    const cmd = process.cwd() + '/build/native/' + key
    const p = spawnSync(
      'taskset',
      [
        '-c',
        cpu,
        'bwrap',
        '--unshare-all',
        '--die-with-parent',
        '--clearenv',
        '--ro-bind',
        '/usr',
        '/usr',
        '--symlink',
        'usr/lib',
        '/lib',
        '--symlink',
        'usr/lib64',
        '/lib64',
        '--ro-bind',
        cmd,
        '/program',
        '--dev',
        '/dev',
        '--proc',
        '/proc',
        '/program'
      ],
      { input, maxBuffer: 2 ** 21, timeout: 30000 }
    )
    assert.equal(p.status, 0, p.stderr?.toString() || String(p.signal))
    const out = p.stdout
    assert.equal(out.length, 200 + input.length)
    const values = out.subarray(200)
    if (!reference) {
      reference = values
      for (const [i, o] of nodes.entries()) {
        for (let j = 0; j < 16; j++) {
          const d = values.readDoubleLE((i * 32 + 16 + j) * 8) - o.matrixWorld.elements[j]
          assert(Math.abs(d) < 1e-10, 'Matrix mismatch at node ' + i)
        }
      }
    }
    assert(reference.equals(values), 'Native outputs differed')
    for (let i = 5; i < 25; i++) samples[key].push(Number(out.readBigUInt64LE(i * 8)) / 256 / 1e6)
  }
}
const result = {
  recorded: new Date().toISOString(),
  cpu: os.cpus()[Number(cpu)].model,
  logicalCPU: Number(cpu),
  nodes: n,
  meshes: 1536,
  seconds: 1.3,
  metric: 'ms per complete world propagation, local matrices precomputed',
  runs: 4,
  warmupBatches: 5,
  measuredBatches: 20,
  repeats: 256,
  matches: true,
  rattle: stats(samples.rattle),
  avx: stats(samples.avx)
}
result.avxTimeSavedPercent = 100 * (1 - result.avx.median / result.rattle.median)
fs.writeFileSync('docs/native.json', JSON.stringify(result, null, 2) + '\n')
console.log(
  'Native Rattle O3',
  result.rattle.median,
  'Handwritten x86 AVX',
  result.avx.median,
  'time saved %',
  result.avxTimeSavedPercent
)
