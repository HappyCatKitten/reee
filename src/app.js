import * as reee from '../dist/reee.mjs'
import * as three from 'three'
import { variants, comparison, names } from './variants.js'
import * as mvp from '../tests/fixtures/mvp-0.1.0.mjs'
import simd from '../build/simd.wasm'
import recordedScale from '../docs/scale.json'
import { scale as runScale } from './scale.js'
import { stats } from './benchmark.js'
import native from '../docs/native.json'
import { makeRenderer, makeScene } from './scene.js'
import { benchmark } from './benchmark.js'
import wasm from '../build/engine.wasm'
import recorded from '../docs/results.json'
import notice from '../build/NOTICE.txt.gz'

const $ = (id) => document.getElementById(id)
const icons = {
  swap: 'M3 8h17l-5-5M21 16H4l5 5',
  pause: 'M8 5v14M16 5v14',
  play: 'M6 4l13 8-13 8z',
  reset: 'M3 11a9 9 0 1 1 2.4 7M3 4v7h7',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M6 18L18 6',
  orbit: 'M19 5C13 2 3 10 3 15s10 4 15-1 4-9 0-9M5 6l-1 5 5-1M12 12h.1',
  chip: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5M12 7.5v.1',
  check: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12l3 3 5-6',
  download: 'M4 16v4h16v-4M12 3v12M7 10l5 5 5-5',
  bolt: 'M13.5 2 4 14h7l-1 8 10-13h-7z'
}
const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === 'pause' ? 3 : 1.75}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`
for (const item of document.querySelectorAll('i[data-icon]')) item.innerHTML = icon(item.dataset.icon)

function download(data, name, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
$('licenses').onclick = () => download(notice, 'third-party-notices.txt.gz', 'application/gzip')
$('method').onclick = () => $('details').showModal()
$('close').onclick = () => $('details').close()

async function init() {
  const engines = await variants(wasm, simd, three, mvp, reee)
  let first = 'gpu',
    second = 'three'
  for (const el of [$('candidate'), $('reference')]) {
    for (const [value, name] of Object.entries(names)) el.add(new Option(name, value))
  }
  $('native').textContent =
    'Separate native test on the recorded machine — x86 AVX took ' +
    (native.avx.median * 1000).toFixed(2) +
    ' µs versus ' +
    (native.rattle.median * 1000).toFixed(2) +
    ' µs for native Rattle O3 (' +
    comparison(native.avx.median, native.rattle.median) +
    ') for world propagation only. This test runs outside the browser.'
  const stage = $('stage'),
    previews = {},
    results = new Map(recorded.map((r) => [r.count, r]))
  let active = 'first',
    stat = 'median',
    playing = !matchMedia('(prefers-reduced-motion: reduce)').matches
  let count = 1536,
    yaw = 0,
    pitch = 0,
    time = 0,
    busy = false,
    dirty = true,
    last = 0,
    frames = 0,
    since = 0
  const fmt = (n) => n.toLocaleString('en-US')
  const result = () => results.get(count)
  function show() {
    const r = result(),
      data = r.samples
    $('candidate').value = first
    $('reference').value = second
    document.querySelector('[data-engine=first] span').textContent = names[first]
    document.querySelector('[data-engine=second] span').textContent = names[second]
    $('metrics').innerHTML = [
      ['create', 'Scene creation'],
      ['update', 'CPU update'],
      ['frame', 'Full frame']
    ]
      .map(([key, title]) => {
        const a = data[first][key][stat],
          b = data[second][key][stat],
          max = Math.max(a, b, 0.00001)
        const row = (name, v, kind) =>
          `<div class="row ${kind}"><span>${name}</span><div class="bar"><div style="width:${(100 * v) / max}%"></div></div><strong>${v < 0.001 ? '&lt;0.001' : v.toFixed(3)}</strong></div>`
        return `<div class="metric"><div class="metricHead"><h3>${title}</h3><span class="delta ${a > b ? 'slower' : a < b ? 'faster' : ''}">${comparison(a, b)}</span></div>${row(names[first], a, 'rattle')}${row(names[second], b, 'three')}</div>`
      })
      .join('')
    const checks = r.checks.filter((c) => c.engine === first || c.engine === second)
    const exact = checks.every((c) => c.meanAbsoluteError === 0)
    $('match').textContent = exact ? 'Pixel-perfect match' : 'Render check passed'
    const n = checks.length
    $('checkDetails').textContent = exact
      ? n + ' checks against Three.js · Exact RGBA'
      : n + ' checks against Three.js within tolerance'
    $('benchInfo').textContent =
      'WebGL 2  /  640 × 480  /  ' + data.rattle.frame.values.length + ' frames per engine'
    $('gpu').textContent = r.gpu.replace(/^ANGLE \([^,]+, /, '').replace(/, OpenGL.*$/, '')
    $('source').textContent = (r.browser ? 'Recorded' : 'Local') + ' · ' + fmt(count) + ' meshes'
    $('environment').textContent =
      (r.browser ? 'Recorded in Chrome ' + r.browser + ' on ' + r.cpu : 'Local run') +
      ' · ' +
      new Date(r.recorded).toLocaleString() +
      ' · ' +
      r.gpu
  }
  function change() {
    for (const [key, E] of Object.entries(engines)) {
      if (!previews[key]) {
        const canvas = document.createElement('canvas')
        canvas.setAttribute('aria-label', names[key] + ' trefoil preview')
        stage.append(canvas)
        previews[key] = { canvas, renderer: makeRenderer(E, canvas, true) }
        canvas.onpointerdown = (e) => {
          if (busy) return
          canvas.setPointerCapture(e.pointerId)
          const { clientX: x, clientY: y } = e,
            a = yaw,
            b = pitch
          canvas.onpointermove = (m) => {
            if (!canvas.hasPointerCapture(m.pointerId)) return
            yaw = a + (m.clientX - x) * 0.008
            pitch = b + (m.clientY - y) * 0.008
            dirty = true
          }
        }
        canvas.onlostpointercapture = () => (canvas.onpointermove = null)
      }
      const p = previews[key]
      p.rig?.dispose()
      p.rig = makeScene(E, count)
    }
    resize()
    show()
  }
  function resize() {
    const scale = Math.min(2, devicePixelRatio)
    const w = stage.clientWidth,
      h = stage.clientHeight
    for (const [key, p] of Object.entries(previews)) {
      p.canvas.hidden = (active === 'first' ? first : second) !== key
      p.renderer.setSize(Math.round(w * scale), Math.round(h * scale), false)
      p.rig.resize(w / h)
    }
    dirty = true
  }
  function draw(now) {
    requestAnimationFrame(draw)
    if (!busy && (playing || dirty)) {
      if (playing && last) time += Math.min(0.06, (now - last) / 1000)
      const { renderer, rig } = previews[active === 'first' ? first : second]
      rig.animate(time, yaw, pitch)
      renderer.render(rig.scene, rig.camera)
      if (dirty) {
        $('triangles').textContent = fmt(renderer.info.render.triangles)
        $('calls').textContent = fmt(renderer.info.render.calls)
        $('fps').textContent = '—'
        frames = 0
        since = now
        dirty = false
      } else if (++frames && now - since >= 600) {
        $('fps').textContent = String(Math.round((frames * 1000) / (now - since)))
        since = now
        frames = 0
      }
    }
    last = now
  }
  function toggle(kind, fn) {
    const buttons = document.querySelectorAll('[data-' + kind + ']')
    for (const btn of buttons)
      btn.onclick = () => {
        for (const b of buttons) b.setAttribute('aria-pressed', String(b === btn))
        fn(btn.dataset[kind])
      }
  }
  function setPair(a, b) {
    first = a
    second = b
    show()
    resize()
  }
  $('swap').onclick = () => setPair(second, first)
  $('candidate').onchange = (e) => setPair(e.target.value, e.target.value === second ? first : second)
  $('reference').onchange = (e) => setPair(e.target.value === first ? second : first, e.target.value)
  toggle('engine', (v) => {
    active = v
    resize()
  })
  toggle('stat', (v) => {
    stat = v
    show()
  })
  function play() {
    $('pause').title = playing ? 'Pause animation' : 'Play animation'
    $('pause').setAttribute('aria-label', $('pause').title)
    $('pause').innerHTML = icon(playing ? 'pause' : 'play')
    dirty = true
  }
  $('pause').onclick = () => {
    playing = !playing
    play()
  }
  $('reset').onclick = () => {
    time = pitch = yaw = 0
    dirty = true
  }
  $('expand').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen()
  $('meshes').onchange = (e) => {
    count = Number(e.target.value)
    $('status').textContent = ''
    change()
  }
  let scaleReport = recordedScale
  function showScale() {
    const table = document.createElement('table')
    function row(labels) {
      const tr = table.insertRow()
      for (const value of labels) {
        const td = tr.insertCell()
        td.textContent = value
        if (value.endsWith('faster')) td.className = 'saving'
        if (value.endsWith('slower')) td.className = 'loss'
      }
    }
    row(['Cubes', 'Reee', 'Three CPU', 'Three GPU'])
    for (const entry of scaleReport.rows) {
      const values = ['reee', 'three', 'shader'].map((key) => entry[key].frame.median)
      row([fmt(entry.count), ...values.map((v) => v.toFixed(3))])
      row(['Reee vs', '', ...values.slice(1).map((v) => comparison(values[0], v))])
    }
    $('gridResults').replaceChildren(table)
    $('scaleNote').textContent =
      (scaleReport.browser ? 'Recorded · 108' : 'Local · 36') +
      ' frames per size and engine · ' +
      scaleReport.device
  }
  $('scale').onclick = () => {
    showScale()
    $('scales').showModal()
  }
  $('dismiss').onclick = () => $('scales').close()
  $('scales').oncancel = (e) => {
    if (busy) e.preventDefault()
  }
  $('scaleExport').onclick = () =>
    download(JSON.stringify(scaleReport, null, 2), 'reee-scale.json', 'application/json')
  $('scaleRun').onclick = async () => {
    busy = true
    const buttons = $('scales').querySelectorAll('button')
    for (const button of buttons) button.disabled = true
    try {
      const report = { recorded: new Date().toISOString(), rows: [] }
      for (const { count } of recordedScale.rows) {
        $('scaleNote').textContent = 'Measuring ' + fmt(count) + ' cubes…'
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const { device, checks, samples } = await runScale(engines.gpu, three, count)
        report.device = device
        const row = { count, checks }
        for (const [key, values] of Object.entries(samples))
          row[key] = { submit: stats(values.submit), frame: stats(values.frame) }
        report.rows.push(row)
      }
      scaleReport = report
      showScale()
    } catch (error) {
      $('scaleNote').textContent = 'Scale test failed. ' + error.message
    } finally {
      busy = false
      dirty = true
      for (const button of buttons) button.disabled = false
    }
  }
  $('export').onclick = () =>
    download(JSON.stringify([...results.values()], null, 2), 'reee.json', 'application/json')
  $('run').onclick = async () => {
    busy = true
    const controls = document.querySelectorAll('button,select')
    controls.forEach((x) => (x.disabled = true))
    const label = $('run').querySelector('span')
    $('status').textContent = ''
    try {
      const current = await benchmark(
        engines,
        count,
        (v, t) => (label.textContent = t + ' ' + Math.round(v * 100) + '%')
      )
      results.set(count, current)
      show()
    } catch (e) {
      $('status').textContent = 'Benchmark failed. ' + e.message
    } finally {
      busy = false
      dirty = true
      label.textContent = 'Run benchmark'
      controls.forEach((x) => (x.disabled = false))
    }
  }
  change()
  play()
  new ResizeObserver(resize).observe(stage)
  requestAnimationFrame(draw)
}
init().catch((e) => {
  $('status').textContent = 'Preview unavailable. ' + e.message
  console.error(e)
})
