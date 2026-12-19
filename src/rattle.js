import { fieldClass } from './field.js'
import { WebGLRenderer, BatchedRenderer } from './renderer.js'

// The optional hand-written SIMD module shares the Rattle core's memory.
export async function createRattle(bytes, simdBytes) {
  const fail = (...args) => {
    throw Error('Rattle kernel error ' + args.join(' '))
  }
  const { instance } = await WebAssembly.instantiate(bytes, {
    rattle: { abort: fail, trap: fail },
    sys: { write: fail, report: fail }
  })
  const k = instance.exports
  const limit = 32768
  // Geometry generation and the camera scratch matrix are independent of
  // the retained scene. A graph change is the only time slots are rebound.
  const base = k.rattle_map(BigInt(128 + 2621440 + (limit + 1) * 448))
  if (!base) throw Error('Rattle arena allocation failed')
  const input = base + 128n
  const memory = k.memory.buffer
  const matrix = new Float64Array(memory, Number(base), 16)
  const math = simdBytes
    ? (await WebAssembly.instantiate(simdBytes, { env: { memory: k.memory } })).instance.exports
    : k
  const map = (Type, addr, length) => new Type(memory, Number(addr), length)
  function allocate(address, capacity) {
    const n = BigInt(capacity)
    const matrices = address + n * 72n
    const metadata = matrices + n * 256n
    const changes = metadata + n * 12n
    const indices = changes + n * 4n
    const uniforms = indices + n * 4n
    return {
      address,
      capacity,
      matrices,
      metadata,
      changes,
      indices,
      uniforms,
      rows: map(Float64Array, address, capacity * 9),
      state: map(Uint32Array, metadata, capacity * 3),
      queue: map(Uint32Array, changes, capacity),
      list: map(Uint32Array, indices, capacity),
      views: map(Float32Array, uniforms, capacity * 25),
      objects: [],
      drawables: [],
      size: 0,
      version: 0,
      visibility: true,
      lastCamera: null
    }
  }
  const graph = allocate(input + 2621440n, limit)
  const lens = allocate(input + 2621440n + BigInt(limit * 448), 1)
  function release(g) {
    for (const node of g.objects) {
      // Detached objects must never point at another object's matrix slot.
      node.matrix._array = node.matrix.elements.slice()
      node.matrixWorld._array = node.matrixWorld.elements.slice()
      node._graph = null
    }
    g.objects.length = g.drawables.length = g.size = 0
    g.lastCamera = null
    g.visibility = true
  }
  function bind(g, node, parent) {
    const index = g.objects.length
    if (index >= g.capacity) throw RangeError('Scene exceeds 32,768 nodes')
    node._graph = g
    node._index = index
    g.objects.push(node)
    const slot = g.matrices + BigInt(index * 256)
    node.matrix._array = map(Float64Array, slot, 16)
    node.matrixWorld._array = map(Float64Array, slot + 128n, 16)
    g.state[index * 3] = parent
    g.state[index * 3 + 1] = 1
    g.queue[g.size++] = index
    const { position: t, rotation: r, scale: s } = node
    const p = index * 9
    g.rows[p] = t.x
    g.rows[p + 1] = t.y
    g.rows[p + 2] = t.z
    g.rows[p + 3] = r.x
    g.rows[p + 4] = r.y
    g.rows[p + 5] = r.z
    g.rows[p + 6] = s.x
    g.rows[p + 7] = s.y
    g.rows[p + 8] = s.z
    for (const child of node.children) bind(g, child, index)
  }
  function evaluate(root) {
    const g = root.isCamera && !root.children.length ? lens : graph
    if (g.objects[0] !== root) {
      release(g)
      try {
        bind(g, root, 0)
      } catch (error) {
        release(g)
        throw error
      }
    }
    if (g.size) {
      k.prepare(g.address, g.matrices, g.changes, BigInt(g.size))
      math.world(g.metadata, g.matrices, BigInt(g.objects.length))
      g.size = 0
      g.version++
    }
    return g
  }
  function visible(g, node) {
    if (!node.visible) return
    if (node.isMesh && node.material?.visible !== false) {
      g.list[g.drawables.length] = node._index
      g.drawables.push(node)
    }
    for (const child of node.children) visible(g, child)
  }
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) {
      this.set(x, y, z)
    }
    set(x, y, z) {
      this.x = x
      this.y = y
      this.z = z
      return this
    }
    copy(v) {
      return this.set(v.x, v.y, v.z)
    }
    add(v) {
      return this.set(this.x + v.x, this.y + v.y, this.z + v.z)
    }
    multiplyScalar(s) {
      return this.set(this.x * s, this.y * s, this.z * s)
    }
  }
  // Only edits enqueue work. A node is listed once even if all nine values
  // change before the next update. Pre-bind changes stay on the JS object.
  class Transform extends Vector3 {
    constructor(node, start, value) {
      super(value, value, value)
      this.owner = node
      this.start = start
    }
    write(axis, v) {
      const o = this.owner,
        g = o?._graph
      if (!g) return
      const i = o._index
      g.rows[9 * i + this.start + axis] = v
      if (!g.state[3 * i + 1]) {
        g.state[3 * i + 1] = 1
        g.queue[g.size++] = i
      }
    }
    get x() {
      return this._x
    }
    get y() {
      return this._y
    }
    get z() {
      return this._z
    }
    set x(v) {
      if (v !== this._x) {
        this._x = v
        this.write(0, v)
      }
    }
    set y(v) {
      if (v !== this._y) {
        this._y = v
        this.write(1, v)
      }
    }
    set z(v) {
      if (v !== this._z) {
        this._z = v
        this.write(2, v)
      }
    }
  }
  class Matrix4 {
    _array = null
    get elements() {
      return (this._array ??= new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]))
    }
  }
  class Object3D {
    _graph = null
    _index = 0
    position = new Transform(this, 0, 0)
    rotation = new Transform(this, 3, 0)
    scale = new Transform(this, 6, 1)
    matrix = new Matrix4()
    matrixWorld = new Matrix4()
    parent = null
    children = []
    _visible = true
    get visible() {
      return this._visible
    }
    set visible(v) {
      this._visible = v
      if (this._graph) this._graph.visibility = true
    }
    add(...nodes) {
      for (const node of nodes) {
        for (let p = this; p; p = p.parent) if (p === node) throw Error('Scene graph cycle')
        node.parent?.remove(node)
        if (this._graph) release(this._graph)
        if (node._graph) release(node._graph)
        this.children.push(node)
        node.parent = this
      }
      return this
    }
    remove(...nodes) {
      for (const node of nodes) {
        const i = this.children.indexOf(node)
        if (i !== -1) {
          if (this._graph) release(this._graph)
          this.children.splice(i, 1)
          node.parent = null
        }
      }
      return this
    }
    traverse(fn) {
      fn(this)
      for (const child of this.children) child.traverse(fn)
    }
    updateMatrixWorld() {
      let root = this
      while (root.parent) root = root.parent
      evaluate(root)
    }
  }
  class Group extends Object3D {}
  class Scene extends Object3D {
    draw(camera, submit) {
      camera.updateMatrixWorld()
      const g = evaluate(this)
      if (g.visibility) {
        g.drawables.length = 0
        visible(g, this)
        g.visibility = false
        g.lastCamera = null
      }
      const n = g.drawables.length
      if (
        g.lastCamera !== camera ||
        g.cameraVersion !== camera._version ||
        g.lastVersion !== g.version
      ) {
        matrix.set(camera.matrixWorldInverse.elements)
        math.view(base, g.matrices, g.uniforms, g.indices, BigInt(n))
        g.lastCamera = camera
        g.cameraVersion = camera._version
        g.lastVersion = g.version
      }
      for (let i = 0; i < n; i++) {
        const mesh = g.drawables[i]
        if (mesh.material?.visible !== false) submit(mesh, g.views, 25 * i)
      }
    }
  }
  class PerspectiveCamera extends Object3D {
    isCamera = true
    _version = 0
    matrixWorldInverse = new Matrix4()
    projectionMatrix = new Matrix4()
    constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
      super()
      Object.assign(this, { fov, aspect, near, far })
      this.updateProjectionMatrix()
    }
    updateProjectionMatrix() {
      const { fov, aspect, near, far } = this
      if (!(fov > 0 && fov < 180 && aspect > 0 && near > 0 && far > near && Number.isFinite(far)))
        throw RangeError('Invalid perspective frustum')
      k.perspective(base, fov, aspect, near, far)
      this.projectionMatrix.elements.set(matrix)
    }
    updateMatrixWorld() {
      super.updateMatrixWorld()
      if (this._lastGraph === this._graph && this._lastVersion === this._graph.version) return
      this._lastGraph = this._graph
      this._lastVersion = this._graph.version
      this._version++
      matrix.set(this.matrixWorld.elements)
      k.invert(base)
      this.matrixWorldInverse.elements.set(matrix)
    }
  }
  class Geometry {
    listeners = new Set()
    read(vertices, indices) {
      const attribute = (offset) => ({
        array: new Float32Array(memory, Number(input) + offset, 3 * vertices).slice(),
        itemSize: 3,
        count: vertices
      })
      this.attributes = { position: attribute(0), normal: attribute(vertices * 12) }
      this.index = {
        array: new Uint16Array(memory, Number(input) + vertices * 24, indices).slice(),
        count: indices
      }
    }
    dispose() {
      for (const fn of this.listeners) fn()
      this.listeners.clear()
    }
  }
  class BoxGeometry extends Geometry {
    constructor(w = 1, h = 1, d = 1) {
      super()
      if (Math.min(w, h, d) <= 0) throw RangeError('Expected positive box dimensions')
      k.box_mesh(input, w, h, d)
      this.read(24, 36)
    }
  }
  class SphereGeometry extends Geometry {
    constructor(radius = 1, width = 32, height = 16) {
      super()
      const w = Math.max(3, Math.floor(width)),
        h = Math.max(2, Math.floor(height))
      const vertices = (w + 1) * (h + 1)
      if (!(radius > 0 && vertices <= 65536))
        throw RangeError('Expected positive radius and at most 65,536 vertices')
      k.sphere_mesh(input, radius, BigInt(w), BigInt(h))
      this.read(vertices, 6 * w * (h - 1))
    }
  }
  class Mesh extends Object3D {
    isMesh = true
    _material = null
    get material() {
      return this._material
    }
    set material(m) {
      this._material = m
      if (this._graph) this._graph.visibility = true
    }
    constructor(geometry, material) {
      super()
      this.geometry = geometry
      this.material = material
    }
  }
  class ShaderMaterial {
    _visible = true
    get visible() {
      return this._visible
    }
    set visible(v) {
      this._visible = v
      graph.visibility = true
    }
    constructor({ vertexShader, fragmentShader, uniforms = {} }) {
      Object.assign(this, { vertexShader, fragmentShader, uniforms })
    }
    dispose() {} // Shader programs are shared and owned by the renderer.
  }
  const vertexShader = `
    varying vec3 vNormal;
    void main() {
      vNormal = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * (modelViewMatrix * vec4(position,1.0));
    }`
  class MeshNormalMaterial extends ShaderMaterial {
    constructor() {
      super({
        vertexShader,
        fragmentShader: `
        varying vec3 vNormal;
        void main(){ gl_FragColor = vec4(normalize(vNormal)*0.5+0.5,1.0); }`
      })
    }
  }
  class MeshBasicMaterial extends ShaderMaterial {
    constructor({ color = 0xffffff } = {}) {
      super({
        vertexShader,
        fragmentShader: 'uniform vec3 tint; void main(){ gl_FragColor=vec4(tint,1.0); }',
        uniforms: {
          tint: {
            value: new Vector3((color >> 16) & 255, (color >> 8) & 255, color & 255).multiplyScalar(
              1 / 255
            )
          }
        }
      })
    }
  }
  return {
    Vector3,
    Matrix4,
    Object3D,
    Group,
    Scene,
    PerspectiveCamera,
    BoxGeometry,
    SphereGeometry,
    Mesh,
    InstanceField: fieldClass(Mesh),
    ShaderMaterial,
    MeshNormalMaterial,
    MeshBasicMaterial,
    WebGLRenderer,
    BatchedRenderer
  }
}
