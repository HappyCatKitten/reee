import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import http from 'node:http'

const root = 'work/three-r187-tests'
const revision = '7e89746a687bb88271253698fa108b1dd59825d0'
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
await fs.mkdir('work', { recursive: true })
try {
  await fs.access(root)
} catch {
  execFileSync('git', [
    'clone',
    '--filter=blob:none',
    '--depth=1',
    '-b',
    'r187',
    '--single-branch',
    '--no-checkout',
    'https://github.com/mrdoob/three.js.git',
    root
  ])
  git('sparse-checkout', 'init', '--no-cone')
  git(
    'sparse-checkout',
    'set',
    '--no-cone',
    '/test/unit/',
    '/examples/textures/uv_grid_opengl.jpg',
    '/examples/models/fbx/morph_test.fbx'
  )
  git('checkout', '-q')
}
if (git('rev-parse', 'HEAD') !== revision || git('status', '--porcelain'))
  throw Error('Use an unmodified r187 test checkout')
let reference = false
const server = http.createServer(async (req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname.slice(1)
  try {
    if (name.startsWith('test/unit/') && name.endsWith('.html')) {
      let html = await fs.readFile(root + '/' + name, 'utf8')
      // The addon tests import from bare three. Point that name at the
      // same packaged module as the loaders to preserve instanceof/cache.
      if (!reference && name.endsWith('UnitTestsAddons.html'))
        html = html
          .replace('../../src/Three.js', '../../reee.mjs')
          .replace('../../src/Three.WebGPU.js', '../../webgpu.mjs')
          .replace('../../src/Three.TSL.js', '../../tsl.mjs')
      res.setHeader('content-type', 'text/html')
      res.end(
        html
          .replace(/<link[^>]*>/g, '')
          .replace(/https:\/\/cdn.*?qunit.min.js/, '/qunit.js')
          .replace(
            /<script type="importmap">/,
            `<script>window.failed=[];QUnit.on('testEnd',t=>{if(t.status==='failed')window.failed.push(t.fullName.join(' / '))})</script><script type="importmap">`
          )
      )
      return
    }
    const file =
      name === 'qunit.js'
        ? 'node_modules/qunit/qunit/qunit.js'
        : name.startsWith('test/unit/') ||
            name.startsWith('examples/textures/') ||
            name.startsWith('examples/models/')
          ? root + '/' + name
          : (reference ? 'node_modules/three/' : 'dist/') + name
    if (
      !['.js', '.mjs', '.wasm', '.json', '.glsl', '.wgsl', '.fbx', '.jpg'].includes(path.extname(file))
    )
      throw Error('Unexpected request')
    const data = await fs.readFile(file)
    res.setHeader(
      'content-type',
      file.endsWith('.jpg')
        ? 'image/jpeg'
        : file.endsWith('.wasm')
          ? 'application/wasm'
          : 'text/javascript'
    )
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const browser = await chromium.launch({
  channel: 'chromium',
  args: [
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
    '--disable-vulkan-surface',
    '--ignore-gpu-blocklist',
    '--use-angle=gl'
  ]
})
try {
  const result = { revision, browser: browser.version() }
  for (const build of ['three', 'reee']) {
    result[build] = {}
    reference = build === 'three'
    for (const pageName of ['UnitTests', 'UnitTestsAddons']) {
      const page = await browser.newPage()
      page.on('pageerror', (e) => console.error(e.message))
      page.on('response', (r) => {
        if (r.status() >= 400) console.log(r.status(), r.url())
      })
      page.on('console', (m) => {
        if (m.type() === 'error') console.error(m.text().slice(0, 400))
      })
      await page.goto('http://127.0.0.1:' + server.address().port + '/test/unit/' + pageName + '.html')
      result.adapter = await page.evaluate(async () => {
        const info = (await navigator.gpu?.requestAdapter())?.info
        return info ? [info.vendor, info.architecture, info.description].join(' ') : 'unavailable'
      })
      console.log(result.adapter)
      await page.waitForFunction(() => window._QUnitStats, null, { timeout: 120000 })
      const counts = await page.evaluate(() => window._QUnitStats)
      counts.failures = await page.evaluate(() => window.failed)
      console.log(build, pageName, counts)
      result[build][pageName] = counts
      if (counts.passed === 0) process.exitCode = 1
      if (!reference) {
        const other = result.three[pageName]
        if (other.total !== counts.total || counts.failed > 0) process.exitCode = 1
      }
      await page.close()
    }
  }
  if (!process.exitCode) await fs.writeFile('docs/upstream.json', JSON.stringify(result, null, 2) + '\n')
} finally {
  await browser.close()
  server.close()
}
