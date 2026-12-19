import { timeSavings } from './variants.js'
import { makeScene, makeRenderer } from './scene.js'
const width = 640,
  height = 480
const tick = () => new Promise((resolve) => requestAnimationFrame(resolve))
const now = () => performance.now()
export const stats = (values) => {
  const arr = [...values].sort((a, b) => a - b)
  return {
    median: (arr[arr.length / 2 - 1] + arr[arr.length / 2]) / 2,
    p95: arr[Math.ceil(arr.length * 0.95) - 1],
    values
  }
}

function setup(E, count) {
  const renderer = makeRenderer(E, document.createElement('canvas'), false)
  renderer.setSize(width, height, false)
  const gl = renderer.getContext()
  const rig = makeScene(E, count, width / height)
  const pixel = new Uint8Array(4)
  const sample = (t, full = false) => {
    rig.animate(t)
    renderer.render(rig.scene, rig.camera)
    // Readback forces completion (gl.finish can return early in browsers).
    const w = full ? width : 1,
      h = full ? height : 1
    const bytes = full ? new Uint8Array(w * h * 4) : pixel
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    return bytes
  }
  function update(i) {
    rig.animate(i / 60)
    rig.scene.updateMatrixWorld(true)
    rig.camera.updateMatrixWorld(true)
  }
  function create() {
    const start = now()
    const temp = makeScene(E, count, width / height)
    const ms = now() - start
    temp.dispose()
    return ms
  }
  return {
    renderer,
    gl,
    sample,
    update,
    create,
    dispose() {
      rig.dispose()
      renderer.dispose()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}

function check(a, b, count, t, engine) {
  const x = a.sample(t, true),
    y = b.sample(t, true)
  const { calls, triangles } = a.renderer.info.render,
    other = b.renderer.info.render
  if (
    calls !== (engine === 'batch' || engine === 'gpu' ? 2 : count) ||
    other.calls !== count ||
    !triangles ||
    triangles !== other.triangles
  )
    throw Error('Draw or triangle count mismatch')
  let covered = 0,
    changed = 0,
    total = 0
  for (let i = 0; i < x.length; i += 4) {
    if (x[i + 3]) covered++
    let max = 0
    for (let j = i; j < i + 4; j++) {
      const delta = Math.abs(x[j] - y[j])
      max = Math.max(max, delta)
      total += delta
    }
    if (max > 2) changed++
  }
  const ratio = changed / (width * height)
  if (covered < 5000 || ratio > 0.005 || a.gl.getError() || b.gl.getError())
    throw Error('Render parity failed at ' + t + ' s (' + changed + ' differing pixels)')
  return {
    engine,
    seconds: t,
    calls,
    triangles,
    covered,
    changed,
    ratio,
    meanAbsoluteError: total / x.length
  }
}

export async function benchmark(engines, count = 384, progress = () => {}) {
  const runners = [],
    keys = Object.keys(engines)
  const result = {
    count,
    width,
    height,
    recorded: new Date().toISOString(),
    userAgent: navigator.userAgent,
    three: '0.187.0',
    warmup: 24,
    blocks: keys.length * 2,
    perBlock: 10,
    batch: 12,
    samples: {},
    checks: []
  }
  try {
    for (const key of keys) {
      runners.push(setup(engines[key], count))
      result.samples[key] = { create: [], update: [], frame: [] }
    }
    const gl = runners[0].gl,
      ext = gl.getExtension('WEBGL_debug_renderer_info')
    result.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    function verify(t) {
      const ref = runners[keys.indexOf('three')]
      for (const [i, key] of keys.entries())
        if (key !== 'three') result.checks.push(check(runners[i], ref, count, t, key))
    }
    for (const t of [0, 0.8, 2.4]) verify(t)
    progress(0, 'Warming up')
    for (let i = 0; i < result.warmup; i++) {
      for (const r of runners) {
        if (i < 6) r.create()
        for (let j = 0; j < result.batch; j++) r.update(i * result.batch + j)
        r.sample(i / 60)
      }
      if (i % 6 === 5) await tick()
    }
    for (let block = 0; block < result.blocks; block++) {
      // Balance every position twice and reverse the second cycle.
      const order = keys.map((_, i) => (i + block) % keys.length)
      if (block >= keys.length) order.reverse()
      for (const index of order) {
        await tick()
        const r = runners[index],
          data = result.samples[keys[index]]
        for (let i = 0; i < 2; i++) data.create.push(r.create())
        for (let i = 0; i < result.perBlock; i++) {
          const start = now()
          for (let j = 0; j < result.batch; j++)
            r.update((block * result.perBlock + i) * result.batch + j)
          data.update.push((now() - start) / result.batch)
        }
        for (let i = 0; i < result.perBlock; i++) {
          const t = (block * result.perBlock + i) / 60
          const start = now()
          r.sample(t)
          data.frame.push(now() - start)
        }
        progress(
          (keys.length * block + order.indexOf(index) + 1) / (keys.length * result.blocks),
          'Measuring'
        )
      }
    }
    for (const engine of Object.values(result.samples))
      for (const metric of Object.keys(engine)) engine[metric] = stats(engine[metric])
    verify(1.3)
    result.timeSavedPercent = timeSavings(result.samples)
    return result
  } finally {
    for (const r of runners) r.dispose()
  }
}
