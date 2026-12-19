import { chromium } from 'playwright'
import { serve } from './server.js'
import { stats } from '../src/benchmark.js'
import { comparison } from '../src/variants.js'
import fs from 'node:fs/promises'
import os from 'node:os'
const server = await serve()
const args = ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist']
const browser = await chromium.launch({ channel: 'chromium', args })
const pilot = process.argv.includes('--pilot')
const sizes = pilot ? [100000] : [1536, 10000, 50000, 100000]
const results = []
try {
  for (let i = 0; i < (pilot ? 1 : 3); i++)
    for (let j = 0; j < sizes.length; j++) {
      const count = sizes[(j + i) % sizes.length]
      const page = await browser.newPage()
      await page.goto(server.url + '/test.html')
      const result = await page.evaluate(async (n) => {
        const { scale } = await import('/src/scale.js')
        return scale(
          await import('/dist/reee-fast.mjs'),
          await import('/node_modules/three/build/three.module.js'),
          n
        )
      }, count)
      await page.close()
      results.push({ ...result, count })
      console.log(
        i + 1,
        count,
        ...Object.entries(result.samples).map(([k, v]) => k + ' ' + stats(v.frame).median.toFixed(3))
      )
    }
  if (new Set(results.map((r) => r.device)).size !== 1) throw Error('Device changed')
  const report = {
    recorded: new Date().toISOString(),
    cpu: os.cpus()[0].model,
    browser: browser.version(),
    args,
    device: results[0].device,
    rows: []
  }
  for (const count of sizes) {
    const group = results.filter((r) => r.count === count)
    const row = { count, checks: group.flatMap((r) => r.checks) }
    for (const key of ['reee', 'three', 'shader']) {
      row[key] = {}
      for (const m of ['submit', 'frame']) {
        const values = group.map((r) => r.samples[key][m])
        row[key][m] = { ...stats(values.flat()), trialMedians: values.map((v) => stats(v).median) }
      }
    }
    row.delta = {}
    for (const baseline of ['three', 'shader']) {
      row.delta[baseline] = {}
      for (const m of ['submit', 'frame'])
        row.delta[baseline][m] = comparison(row.reee[m].median, row[baseline][m].median)
    }
    console.log(count, row.delta)
    report.rows.push(row)
  }
  if (!pilot) await fs.writeFile('docs/scale.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
  server.close()
}
