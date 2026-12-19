import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { serve } from '../scripts/server.js'

test('Standalone module draws the same spinning cubes as Three.js', async () => {
  const server = await serve()
  const browser = await chromium.launch({
    channel: 'chromium',
    args: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist']
  })
  try {
    const page = await browser.newPage()
    await page.goto(server.url + '/test.html')
    const checks = await page.evaluate(async () => {
      const engines = [
        await import('/dist/reee-fast.mjs'),
        await import('/node_modules/three/build/three.module.js')
      ]
      const frames = engines.map((E) => {
        const renderer = new E.WebGLRenderer()
        renderer.setSize(256, 256)
        const gl = renderer.getContext()
        const scene = new E.Scene()
        const camera = new E.PerspectiveCamera(54, 1, 0.1, 100)
        camera.position.z = 3
        const cube = new E.Mesh(new E.BoxGeometry(), new E.MeshNormalMaterial())
        scene.add(cube)
        const pictures = []
        for (const t of [0.2, 0.9, 1.4]) {
          cube.rotation.x = t
          cube.rotation.y = 1.5 * t
          if (t > 1) cube.material = new E.MeshBasicMaterial({ color: 0xe75a28 })
          renderer.render(scene, camera)
          const data = new Uint8Array(256 * 256 * 4)
          gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, data)
          pictures.push(data)
        }
        cube.geometry.dispose()
        cube.material.dispose()
        renderer.dispose()
        return pictures
      })
      return frames[0].map((image, index) => {
        let changed = 0,
          covered = 0
        for (let i = 0; i < image.length; i += 4) {
          if (image[i] + image[i + 1] + image[i + 2] > 0) covered++
          if ([0, 1, 2].some((j) => Math.abs(image[i + j] - frames[1][index][i + j]) > 2)) changed++
        }
        return { changed, covered }
      })
    })
    for (const c of checks) {
      assert.ok(c.covered > 5000)
      assert.ok(c.changed <= 8, JSON.stringify(c))
    }
  } finally {
    await browser.close()
    server.close()
  }
})
