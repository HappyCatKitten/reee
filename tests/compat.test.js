import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import { resolve, dirname } from 'node:path'
import * as R from 'reee'
import * as T from 'three'
import { geometryStats, enableGeometry } from 'reee/kernels'
import { OBJLoader } from 'reee/addons/loaders/OBJLoader.js'
import { GLTFLoader } from 'reee/examples/jsm/loaders/GLTFLoader.js'

function signatures(obj) {
  return Object.getOwnPropertyNames(obj)
    .sort()
    .map((key) => {
      const d = Object.getOwnPropertyDescriptor(obj, key)
      return [key, typeof d.value, d.value?.length, !!d.get, !!d.set]
    })
}
for (const suffix of ['', '/tsl', '/webgpu']) {
  test('r187 exports and prototype signatures ' + (suffix || 'main'), async () => {
    const api = await import('reee' + suffix)
    const reference = await import('three' + suffix)
    assert.deepEqual(Object.keys(api), Object.keys(reference))
    for (const [key, value] of Object.entries(reference)) {
      assert.equal(typeof api[key], typeof value, key)
      if (typeof value === 'function') {
        assert.equal(
          Object.getOwnPropertyDescriptor(api[key], 'length')?.value,
          Object.getOwnPropertyDescriptor(value, 'length')?.value,
          key
        )
        if (Object.hasOwn(value, 'prototype'))
          assert.deepEqual(
            signatures(Object.getOwnPropertyDescriptor(api[key], 'prototype').value),
            signatures(Object.getOwnPropertyDescriptor(value, 'prototype').value),
            key
          )
      } else if (value === null || typeof value !== 'object') assert.equal(api[key], value, key)
    }
  })
}
test('Both Node module formats and standalone browser build match the main r187 export list', async () => {
  const keys = Object.keys(T).sort()
  assert.equal(keys.length, 443)
  for (const entry of [
    createRequire(import.meta.url)('reee'),
    await import('../dist/reee-standalone.mjs')
  ]) {
    assert.deepEqual(Object.keys(entry).sort(), keys)
    assert.equal(new entry.Vector3(1, 2, 3).lengthSq(), 14)
  }
  assert.equal((await import('reee/webgpu')).Mesh, R.Mesh)
  assert.notEqual(T.BufferGeometry, R.BufferGeometry)
})
test('Every packaged addon asset exists, with local imports resolving inside the distribution', () => {
  const root = 'node_modules/three/examples/jsm'
  for (const file of fs.readdirSync(root, { recursive: true })) {
    if (!fs.statSync(root + '/' + file).isFile()) continue
    const target = 'dist/examples/jsm/' + file
    assert.ok(fs.existsSync(target), file)
    if (!file.endsWith('.js')) continue
    const text = fs.readFileSync(target, 'utf8')
    for (const match of text.matchAll(/(?:^|\n)(?:import|export)\s+[^;]*?\sfrom\s+['"]([^'"]+)['"]/g)) {
      const id = match[1]
      assert.ok(!/^three(?:$|\/)/.test(id), file + ' ' + id)
      if (id.startsWith('.')) assert.ok(fs.existsSync(resolve(dirname(target), id)), file + ' ' + id)
    }
  }
})
test('Loaders, picking, animation, skinning, textures, materials and scene serialization', async () => {
  const group = new OBJLoader().parse('v -1 -1 0\nv 1 -1 0\nv 0 1 0\nf 1 2 3\n')
  assert.ok(group instanceof R.Group)
  const hit = new R.Raycaster(new R.Vector3(0, 0, 3), new R.Vector3(0, 0, -1)).intersectObject(group)
  assert.equal(hit[0].distance, 3)
  const asset = await new GLTFLoader().parseAsync(
    JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: 'Joint', translation: [1, 2, 3] }]
    }),
    ''
  )
  assert.ok(asset.scene instanceof R.Group)
  const bone = new R.Bone()
  const geo = new R.BoxGeometry()
  const material = new R.MeshStandardMaterial({
    map: new R.DataTexture(new Uint8Array([0, 5, 7, 255]), 1, 1)
  })
  const mesh = new R.SkinnedMesh(geo, material)
  mesh.add(bone)
  mesh.bind(new R.Skeleton([bone]))
  const mixer = new R.AnimationMixer(bone)
  mixer
    .clipAction(
      new R.AnimationClip('rotate', 1, [new R.NumberKeyframeTrack('.rotation[x]', [0, 1], [0, 2])])
    )
    .play()
  mixer.update(0.25)
  mesh.updateMatrixWorld()
  mesh.skeleton.update()
  assert.equal(bone.rotation.x, 0.5)
  assert.ok(Math.abs(mesh.skeleton.boneMatrices[5] - Math.cos(0.5)) < 1e-6)
  const scene = new R.Scene()
  scene.add(new R.Mesh(geo, material), new R.OrthographicCamera(), new R.DirectionalLight())
  const restored = new R.ObjectLoader().parse(scene.toJSON())
  assert.ok(restored.children[0].material.map.isDataTexture)
  assert.ok(restored.children[1].isOrthographicCamera)
  assert.ok(restored.children[2].isDirectionalLight)
})
test('Packed geometry kernels match scalar JS, including perspective, chunk boundaries and zero normals', () => {
  for (const n of [511, 512, 16385, 66564]) {
    const a = Float32Array.from({ length: 3 * n }, (_, i) => (i < 6 ? 0 : Math.sin(i * 0.065) * 8))
    for (const method of ['applyMatrix4', 'applyMatrix3', 'applyNormalMatrix', 'transformDirection']) {
      const run = (E) => {
        const attr = new E.BufferAttribute(a.slice(), 3)
        const m = new E.Matrix4().makeRotationZ(0.9).setPosition(3, 2, 1)
        if (method === 'applyMatrix4') m.elements[3] = 0.03
        assert.equal(
          attr[method](
            method === 'applyMatrix3' || method === 'applyNormalMatrix'
              ? new E.Matrix3().setFromMatrix4(m)
              : m
          ),
          attr
        )
        return attr.array
      }
      assert.deepEqual(run(R), run(T), method)
    }
    const bounds = (E) => new E.Box3().setFromBufferAttribute(new E.BufferAttribute(a, 3))
    assert.ok(bounds(R).equals(bounds(T)))
  }
  for (const soup of [false, true]) {
    const run = (E) => {
      let g = new E.SphereGeometry(3, 90, 120)
      if (soup) g = g.toNonIndexed()
      g.deleteAttribute('normal')
      g.computeVertexNormals()
      g.normalizeNormals()
      return g.attributes.normal.array
    }
    assert.deepEqual(run(R), run(T))
  }
  const stat = geometryStats()
  assert.ok(stat.transform >= 12 && stat.bounds >= 3 && stat.normals >= 2)
})
test('Signed zero, NaN and overridden accessors retain r187 semantics', () => {
  const a = new Float32Array(512 * 3)
  a[3] = -0
  a[5] = NaN
  const get = (E) => new E.Box3().setFromBufferAttribute(new E.BufferAttribute(a, 3))
  for (const key of ['min', 'max']) assert.deepEqual(get(R)[key].toArray(), get(T)[key].toArray())
  const prev = geometryStats()
  const attr = new R.BufferAttribute(a, 3)
  attr.getX = () => 5
  attr.applyMatrix4(new R.Matrix4())
  assert.equal(a[0], 5)
  const ints = new R.Uint16BufferAttribute(new Uint16Array(512 * 3), 3, true)
  ints.applyMatrix4(new R.Matrix4().makeTranslation(0.5, 0, 0))
  assert.equal(ints.array[0], 32768)
  enableGeometry(false)
  try {
    new R.BufferAttribute(a, 3).applyMatrix4(new R.Matrix4())
  } finally {
    enableGeometry(true)
  }
  assert.deepEqual(geometryStats(), prev)
})
