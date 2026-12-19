import { chromium } from 'playwright'
import { serve } from './server.js'
import { stats } from '../src/benchmark.js'
import { comparison } from '../src/variants.js'
import fs from 'node:fs/promises'
import os from 'node:os'
const server = await serve()
const args = ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist']
const browser = await chromium.launch({ channel: 'chromium', args })
const trials = []
try {
  for (let trial = 0; trial < 3; trial++) {
    const page = await browser.newPage()
    await page.goto(server.url + '/test.html')
    const result = await page.evaluate(async (trial) => {
      const R = await import('/dist/reee.mjs')
      const T = await import('/node_modules/three/build/three.module.js')
      const { geometryStats } = await import('/dist/kernels.mjs')
      const { benchmark } = await import('/src/benchmark.js')
      const scene = await benchmark(trial % 2 ? { three: T, reee: R } : { reee: R, three: T }, 1536)
      const rows = {}
      const actions = {
        transform: (g) => g.rotateX(0.009),
        bounds: (g) => g.computeBoundingBox(),
        normals: (g) => g.computeVertexNormals(),
        normalize: (g) => g.normalizeNormals()
      }
      const make = (E) => new E.SphereGeometry(3, 256, 256)
      for (const [name, fn] of Object.entries(actions)) {
        const pair = { reee: make(R), three: make(T) }
        const row = (rows[name] = { reee: [], three: [] })
        for (let i = 0; i < 16; i++) for (const g of Object.values(pair)) fn(g)
        for (let block = 0; block < 10; block++) {
          const keys = (trial + block) % 2 ? ['three', 'reee'] : ['reee', 'three']
          for (const k of keys) {
            const g = pair[k]
            for (let i = 0; i < 6; i++) {
              const start = performance.now()
              fn(g)
              row[k].push(performance.now() - start)
            }
          }
        }
        for (const key of ['position', 'normal']) {
          const a = pair.reee.attributes[key].array,
            b = pair.three.attributes[key].array
          for (let i = 0; i < a.length; i++)
            if (!Object.is(a[i], b[i])) throw Error(name + ' ' + key + ' differs at ' + i)
        }
        if (name === 'bounds' && !pair.reee.boundingBox.equals(pair.three.boundingBox))
          throw Error('Bounds mismatch')
        for (const g of Object.values(pair)) g.dispose()
      }
      rows.frame = { reee: scene.samples.reee.frame.values, three: scene.samples.three.frame.values }
      return { device: scene.gpu, checks: scene.checks, rows, kernels: geometryStats() }
    }, trial)
    trials.push(result)
    console.log('trial', trial + 1, result.kernels)
    await page.close()
  }
  const report = {
    recorded: new Date().toISOString(),
    cpu: os.cpus()[0].model,
    device: trials[0].device,
    browser: browser.version(),
    args,
    tests: {},
    trials
  }
  for (const name of Object.keys(trials[0].rows)) {
    const row = (report.tests[name] = {})
    for (const k of ['reee', 'three']) {
      const groups = trials.map((t) => t.rows[name][k])
      const { median, p95 } = stats(groups.flat())
      row[k] = { median, p95, trialMedians: groups.map((a) => stats(a).median) }
    }
    row.delta = comparison(row.reee.median, row.three.median)
    console.log(name, row.reee.median, row.three.median, row.delta)
  }
  await fs.writeFile('docs/api-benchmark.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
  server.close()
}
