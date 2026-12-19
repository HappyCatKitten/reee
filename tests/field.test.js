import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { serve } from '../scripts/server.js'
import { InstanceField, MeshBasicMaterial } from '../dist/reee-fast.mjs'

test('InstanceField validates edits before mutating data', () => {
  const material = new MeshBasicMaterial()
  assert.throws(() => new InstanceField(null, material, -1), RangeError)
  const field = new InstanceField(null, material, 2)
  const snapshot = field._data.slice()
  assert.throws(() => field.setAt(2, {}), RangeError)
  assert.throws(() => field.setAt(1, { spin: [1, 2] }), RangeError)
  assert.throws(() => field.setAt(1, { tint: [0, 0, 0], offset: [0, NaN, 0] }), TypeError)
  assert.throws(() => field.setAt(0, { speed: 1 }), TypeError)
  assert.deepEqual(field._data, snapshot)
})

test('GPU fields retain descriptors, switch layouts, mix with meshes and release buffers', async () => {
  const server = await serve()
  const browser = await chromium.launch({
    channel: 'chromium',
    args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist']
  })
  try {
    const page = await browser.newPage()
    await page.goto(server.url + '/test.html')
    const result = await page.evaluate(async () => {
      const E = await import('/dist/reee-fast.mjs')
      const scene = new E.Scene(),
        camera = new E.PerspectiveCamera(60, 1, 0.1, 10)
      camera.position.z = 3
      const renderer = new E.WebGLRenderer(),
        gl = renderer.getContext()
      renderer.setSize(128, 128)
      const g = new E.BoxGeometry(),
        red = new E.MeshBasicMaterial({ color: 0xff0000 })
      const f = new E.InstanceField(g, red, 2),
        base = new E.Matrix4()
      base.elements[12] = 100
      f.setAt(1, { base, tint: [0, 1, 0] })
      const frames = []
      function capture() {
        renderer.render(scene, camera)
        const pixel = new Uint8Array(4)
        gl.readPixels(64, 64, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        const info = renderer.info.render
        frames.push([info.calls, info.uploadedBytes, ...pixel.slice(0, 3)])
        if (gl.getError()) throw Error('WebGL error')
      }
      scene.add(f)
      capture()
      f.time = 2
      capture()
      f.setAt(0, { tint: [0, 0, 1] })
      capture()
      f.setAt(0, { scale: [0.7, 0.8, 0.9], spin: [0, 1, 0.2, 0] })
      capture()
      f.setAt(0, { tint: [0, 1, 0] })
      capture()
      f.position.x = 30
      capture()
      f.frustumCulled = false
      f.position.x = 0
      const m = new E.Mesh(g, red)
      m.position.z = 1
      scene.add(m)
      capture()
      m.visible = false
      f.material = new E.MeshNormalMaterial()
      capture()
      f.visible = false
      capture()
      f.dispose()
      g.dispose()
      renderer.dispose()
      return {
        frames,
        fields: renderer.fields.size,
        geometries: renderer.geometries.size,
        records: f._records.size
      }
    })
    assert.deepEqual(result.frames.slice(0, 7), [
      [1, 64, 255, 0, 0],
      [1, 0, 255, 0, 0],
      [1, 32, 0, 0, 255],
      [1, 256, 0, 0, 255],
      [1, 128, 0, 255, 0],
      [1, 0, 0, 0, 0],
      [2, 0, 255, 0, 0]
    ])
    assert.equal(result.frames[7][4], 255)
    assert.deepEqual(result.frames[8], [0, 0, 0, 0, 0])
    assert.equal(result.fields + result.geometries + result.records, 0)
  } finally {
    await browser.close()
    server.close()
  }
})
