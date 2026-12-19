import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as T from 'three'
import { createRattle } from '../src/rattle.js'
const R = await createRattle(fs.readFileSync('build/engine.wasm'))
function match(actual, expected, epsilon = 1e-10) {
  assert.equal(actual.length, expected.length)
  for (let i = 0; i < actual.length; i++)
    assert.ok(Math.abs(actual[i] - expected[i]) <= epsilon, `index ${i}: ${actual[i]} vs ${expected[i]}`)
}
for (const [kind, args] of [
  ['BoxGeometry', [1.2, 3, 7]],
  ['SphereGeometry', [2.7, 24, 16]],
  ['SphereGeometry', [1, 3, 2]]
]) {
  test(kind + ' ' + args, () => {
    const r = new R[kind](...args),
      t = new T[kind](...args)
    for (const a of ['position', 'normal']) match(r.attributes[a].array, t.attributes[a].array, 1e-6)
    match(r.index.array, t.index.array, 0)
  })
}
test('Nested non-uniform transforms and Euler XYZ agree over 200 frames', () => {
  function make(E) {
    const s = new E.Scene(),
      a = new E.Group(),
      b = new E.Object3D()
    s.add(a)
    a.add(b)
    a.position.set(-1, 5, 0.1)
    b.position.set(1, -2, 7)
    a.scale.set(0.1, 2.1, 0.9)
    b.scale.set(0.45, 0.9, 1.3)
    return (i) => {
      const t = 0.317 * i
      a.rotation.set(-t, t / 7, 7 - t)
      b.rotation.set(Math.sin(t), t, -1.34)
      s.updateMatrixWorld(true)
      return [b.matrix.elements, b.matrixWorld.elements]
    }
  }
  const r = make(R),
    t = make(T)
  for (let i = 0; i < 200; i++) {
    const a = r(i),
      b = t(i)
    match(a[0], b[0])
    match(a[1], b[1])
  }
})
test('Perspective, view and inverse-transpose normals', () => {
  const results = [R, T].map((E) => {
    const c = new E.PerspectiveCamera(54, 1.7, 0.04, 90)
    c.position.set(-3, 4, 0.5)
    c.rotation.set(0.1, -0.6, 0.4)
    c.aspect = 1.3
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
    return c
  })
  const [c, t] = results
  match(c.projectionMatrix.elements, t.projectionMatrix.elements)
  match(c.matrixWorldInverse.elements, t.matrixWorldInverse.elements)
  const s = new R.Scene(),
    m = new R.Mesh()
  m.rotation.set(0.77, -1, 0.1)
  m.scale.set(2, 0.25, 1.2)
  s.add(m)
  let calls = 0
  s.draw(c, (_, buf, i) => {
    const mv = new T.Matrix4().multiplyMatrices(t.matrixWorldInverse, m.matrixWorld)
    match(buf.slice(i, i + 16), mv.elements, 1e-6)
    match(buf.slice(i + 16, i + 25), new T.Matrix3().getNormalMatrix(mv).elements, 1e-6)
    calls++
  })
  assert.equal(calls, 1)
})
test('Reparent, remove and hide subtrees', () => {
  const a = new R.Scene(),
    b = new R.Group(),
    m = new R.Mesh()
  a.add(m, b)
  b.add(m)
  assert.deepEqual(a.children, [b])
  assert.throws(() => b.add(a), /cycle/)
  b.visible = false
  a.draw(new R.PerspectiveCamera(), () => assert.fail())
  b.remove(m)
  assert.equal(m.parent, null)
})
test('Geometry and projection limits fail before entering Wasm', () => {
  assert.throws(() => new R.SphereGeometry(1, 500, 500), RangeError)
  assert.throws(() => new R.PerspectiveCamera(180), RangeError)
})
