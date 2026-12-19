import { comparison, timeSavings } from '../src/variants.js'
import { chromium } from 'playwright'
import { serve } from './server.js'
import { stats } from '../src/benchmark.js'
import fs from 'node:fs/promises'
import os from 'node:os'
const server = await serve()
const args = ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist']
const pilot = process.argv.includes('--pilot')
if (pilot) await fs.mkdir('work', { recursive: true })
const sizes = pilot ? [1536] : [96, 384, 1536]
const groups = new Map(sizes.map((n) => [n, []]))
const browser = await chromium.launch({ channel: 'chromium', args })
try {
  for (let trial = 0; trial < (pilot ? 1 : 3); trial++) {
    // Rotate the load order and open a fresh page for every measurement.
    for (let j = 0; j < sizes.length; j++) {
      const n = sizes[(j + trial) % sizes.length]
      const page = await browser.newPage()
      page.on('pageerror', console.error)
      await page.goto(server.url + '/test.html')
      const result = await page.evaluate(async (count) => {
        const { benchmark } = await import('/src/benchmark.js')
        const { variants } = await import('/src/variants.js')
        const mvp = await import('/tests/fixtures/mvp-0.1.0.mjs')
        const three = await import('/node_modules/three/build/three.module.js')
        const get = async (name) => (await fetch('/build/' + name + '.wasm')).arrayBuffer()
        const engines = await variants(
          await get('engine'),
          await get('simd'),
          three,
          mvp,
          await import('/dist/reee.mjs')
        )
        return benchmark(engines, count)
      }, n)
      await page.close()
      groups.get(n).push(result)
      console.log(
        'Trial',
        trial + 1,
        n,
        'meshes, median ms/frame',
        Object.fromEntries(Object.entries(result.samples).map(([k, v]) => [k, v.frame.median]))
      )
    }
  }
  const results = []
  for (const [count, runs] of groups) {
    if (runs.some((r) => r.gpu !== runs[0].gpu)) throw Error('Rendering device changed')
    const summary = {
      ...runs[0],
      browser: browser.version(),
      args,
      cpu: os.cpus()[0].model,
      trials: runs.map((r) => r.recorded),
      samples: {},
      checks: runs.flatMap((r) => r.checks)
    }
    for (const key of Object.keys(runs[0].samples)) {
      const data = (summary.samples[key] = {})
      for (const metric of ['create', 'update', 'frame']) {
        const sets = runs.map((r) => r.samples[key][metric])
        data[metric] = {
          ...stats(sets.flatMap((s) => s.values)),
          trialMedians: sets.map((s) => s.median)
        }
        console.log(
          count,
          key,
          metric,
          data[metric].median,
          data[metric].p95,
          comparison(
            data[metric].median,
            stats(runs.flatMap((r) => r.samples.three[metric].values)).median
          ),
          'vs Three.js'
        )
      }
    }
    summary.timeSavedPercent = timeSavings(summary.samples)
    results.push(summary)
  }
  await fs.writeFile(
    pilot ? 'work/pilot-reee.json' : 'docs/results.json',
    JSON.stringify(results, null, 2) + '\n'
  )
} finally {
  await browser.close()
  server.close()
}
