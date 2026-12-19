import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist']
})
try {
  const p = await browser.newPage({
    offline: true,
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce'
  })
  const url = pathToFileURL('dist/Reee.html').href
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e)
    console.log(String(e))
  })
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 200))
  })
  await p.goto(url)
  await p.waitForSelector('canvas:visible', { timeout: 5000 })
  await p.evaluate(() => document.fonts.ready)
  await p.waitForFunction(() => document.getElementById('calls').textContent === '2', null, {
    timeout: 5000
  })
  const output = process.argv.includes('--save') ? 'docs' : 'work'
  await fs.mkdir('work', { recursive: true })
  await fs.mkdir(output, { recursive: true })
  await p.screenshot({ path: output + '/preview.png' })
  if (output === 'docs')
    await fs.writeFile(
      'docs/preview.json',
      JSON.stringify(
        {
          capturedAt: new Date().toISOString(),
          source: url,
          app: 'Chrome ' + browser.version(),
          type: 'actual screenshot',
          illustration: false,
          description:
            'Reee GPU renderer paused at the start of the 1,536 mesh scene. Timings from docs/results.json.'
        },
        null,
        2
      ) + '\n'
    )
  assert.match(await p.textContent('.metric:last-child .delta'), /faster|slower|Even/)
  await p.selectOption('#candidate', 'reee')
  await p.waitForFunction(() => document.getElementById('calls').textContent === '1,536')
  assert.match(await p.textContent('#match'), /Pixel-perfect/)
  await p.selectOption('#reference', 'mvp')
  await p.selectOption('#candidate', 'batch')
  await p.waitForFunction(() => document.getElementById('calls').textContent === '2')
  await p.click('#swap')
  await p.waitForFunction(() => document.getElementById('calls').textContent === '1,536')
  await p.click('[data-engine=second]')
  await p.waitForFunction(() => document.getElementById('calls').textContent === '2')
  await p.selectOption('#reference', 'three')
  await p.selectOption('#candidate', 'simd')
  await p.click('[data-stat=p95]')
  await p.selectOption('#meshes', '96')
  await p.click('#pause')
  await p.waitForFunction(() => document.getElementById('fps').textContent !== '—', null, {
    timeout: 5000
  })
  await p.click('#pause')
  await p.click('#reset')
  await p.click('#method')
  await p.click('#close')
  await p.click('#run')
  await p.waitForFunction(() => document.getElementById('run').disabled === false, null, {
    timeout: 60000
  })
  assert.equal(await p.textContent('#status'), '')
  assert.match(await p.textContent('#source'), /Local/)
  const [download] = await Promise.all([p.waitForEvent('download'), p.click('#export')])
  const report = JSON.parse(await fs.readFile(await download.path(), 'utf8'))
  assert.equal(report.length, 3)
  assert.equal(report[0].samples.rattle.frame.values.length, 140)
  await p.click('#scale')
  assert.equal(await p.locator('#gridResults tr').count(), 9)
  await p.click('#scaleRun')
  await p.waitForFunction(() => !document.getElementById('scaleRun').disabled, null, { timeout: 120000 })
  assert.match(await p.textContent('#scaleNote'), /^Local/)
  const [scaleFile] = await Promise.all([p.waitForEvent('download'), p.click('#scaleExport')])
  const large = JSON.parse(await fs.readFile(await scaleFile.path(), 'utf8'))
  assert.equal(large.rows.at(-1).count, 100000)
  assert.equal(large.rows.at(-1).reee.frame.values.length, 36)
  await p.click('#dismiss')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'work/mobile.png', fullPage: true })
  assert.equal(await p.evaluate(() => document.body.scrollWidth), 390)
  await p.goto(pathToFileURL('dist/Blades.html').href)
  await p.click('button')
  await p.waitForFunction(
    () => document.querySelector('output').textContent === '1 draw · 0 instance bytes uploaded',
    null,
    { timeout: 5000 }
  )
  await p.click('button')
  await p.setViewportSize({ width: 1000, height: 700 })
  await p.waitForTimeout(100)
  await p.screenshot({ path: 'work/blades.png' })
  await p.goto(pathToFileURL('dist/Studio.html').href)
  await p.waitForFunction(() => document.querySelector('output').textContent.includes('Rattle geometry'))
  await p.click('[data-paint="Ultramarine"]')
  assert.equal(await p.textContent('h1'), 'Ultramarine')
  await p.click('#lights')
  await p.click('#spin')
  await p.waitForTimeout(300)
  await p.click('#spin')
  await p.click('#reset')
  assert.equal(await p.textContent('#status'), '')
  await p.screenshot({ path: 'work/studio.png' })
  assert.deepEqual(errors, [])
  console.log('Offline smoke test passed.')
} finally {
  await browser.close()
}
