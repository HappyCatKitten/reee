import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as T from 'three'
import { createRattle } from '../src/rattle.js'
import { comparison } from '../src/variants.js'

function close(x, y) {
  assert.equal(x.length, y.length)
  for (let i = 0; i < x.length; i++)
    assert.ok(Math.abs(x[i] - y[i]) <= 1e-6, `Mismatch at ${i} (${x[i]}, ${y[i]})`)
}
test('Timing percentages use baseline time and handle timer quantization', () => {
  assert.equal(comparison(1, 2), '50.0% faster')
  assert.equal(comparison(2, 1), '100.0% slower')
  assert.equal(comparison(1, 1), 'Even')
  assert.equal(comparison(1, 0), 'No baseline')
})
for (const name of ['scalar', 'SIMD']) {
  const R = await createRattle(
    fs.readFileSync('build/engine.wasm'),
    name === 'SIMD' ? fs.readFileSync('build/simd.wasm') : undefined
  )
  test(name + ' caches, ancestor motion, visibility, multiple cameras and reparenting', () => {
    const s = new R.Scene(),
      a = new R.Group(),
      b = new R.Group(),
      m = new R.Mesh(new R.BoxGeometry(), new R.MeshNormalMaterial())
    const c = new R.PerspectiveCamera(),
      d = new R.PerspectiveCamera()
    c.position.z = 5
    d.position.z = 9
    s.add(a, b)
    a.add(m)
    a.position.x = 2
    m.position.x = 3
    b.position.x = -6
    function draw(cam, x, z) {
      let calls = 0
      s.draw(cam, (mesh, buf, offset) => {
        assert.equal(mesh, m)
        assert.equal(offset, 0)
        assert.equal(buf[12], x)
        assert.equal(buf[14], z)
        calls++
      })
      assert.equal(calls, x === null ? 0 : 1)
    }
    draw(c, 5, -5)
    const matrix = m.matrixWorld.elements,
      version = s._graph.version
    draw(c, 5, -5)
    assert.equal(s._graph.version, version)
    a.position.x = 4
    a.position.x = 8
    assert.equal(s._graph.size, 1)
    draw(c, 11, -5)
    assert.equal(m.matrixWorld.elements, matrix)
    assert.equal(s._graph.state[3 * b._index + 2], 0)
    assert.equal(s._graph.state[3 * m._index + 2], 1)
    draw(d, 11, -9)
    draw(c, 11, -5)
    a.visible = false
    draw(c, null)
    assert.equal(s._graph.drawables.length, 0)
    a.visible = true
    m.material.visible = false
    draw(c, null)
    assert.equal(s._graph.drawables.length, 0)
    m.material.visible = true
    draw(c, 11, -5)
    b.add(m)
    draw(c, -3, -5)
    b.remove(m)
    draw(c, null)
    m.updateMatrixWorld()
    assert.equal(m.matrixWorld.elements[12], 3)
    a.add(m)
    draw(c, 11, -5)
    new R.SphereGeometry(1, 200, 200)
    m.position.x = 0
    draw(c, 8, -5)
  })
  test(
    name + ' compares 120 moving frames with Three.js including nonuniform scales and moving camera',
    () => {
      const [r, t] = [R, T].map((E) => {
        const s = new E.Scene(),
          a = new E.Group(),
          b = new E.Group(),
          m = new E.Mesh(new E.BoxGeometry(), new E.MeshNormalMaterial()),
          c = new E.PerspectiveCamera()
        s.add(a)
        a.add(b)
        b.add(m)
        a.scale.set(1.7, 0.42, 1.3)
        b.rotation.set(0.7, 0.45, 0.2)
        m.position.set(-4, 3.8, 0.1)
        return (i) => {
          const f = i * 0.49
          if (i % 3 === 0) a.rotation.set(f, -f * 0.4, 0.1)
          if (i % 3 === 1) m.scale.set(2, 0.9 + 0.5 * Math.cos(f), 0.3)
          if (i % 3 === 2) c.rotation.y = f * 0.078
          c.position.z = 10
          s.updateMatrixWorld(true)
          c.updateMatrixWorld(true)
          if (E === T) {
            const mv = new T.Matrix4().multiplyMatrices(c.matrixWorldInverse, m.matrixWorld)
            return [...mv.elements, ...new T.Matrix3().getNormalMatrix(mv).elements]
          }
          let values
          s.draw(c, (_, data, j) => {
            values = data.slice(j, j + 25)
          })
          return values
        }
      })
      for (let i = 0; i < 120; i++) close(r(i), t(i))
    }
  )
}
