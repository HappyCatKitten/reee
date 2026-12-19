import wasm from '../build/geometry.wasm'

// A private arena shared by synchronous geometry calls. Only exact, packed
// attributes use these kernels. The original methods remain the fallback.
const chunk = 16384
const maxBytes = 32 * 1024 * 1024
let kernel,
  address,
  capacity = 0,
  header,
  vectors,
  disabled = false
const counters = { transform: 0, bounds: 0, normals: 0 }
export function geometryStats() {
  return { ...counters, capacity, disabled }
}
export function enableGeometry(enabled = true) {
  disabled = !enabled
}
function fail() {
  throw Error('Reee geometry kernel trapped')
}
function reserve(bytes) {
  if (disabled || bytes > maxBytes) return false
  if (capacity >= bytes) return true
  const size = 2 ** Math.ceil(Math.log2(Math.max(bytes, 256 * 1024)))
  try {
    // Replacing the arena on growth avoids retaining stale typed views.
    const instance = new WebAssembly.Instance(new WebAssembly.Module(wasm), {
      rattle: { abort: fail },
      sys: { report: fail }
    })
    const ptr = instance.exports.rattle_map(BigInt(size))
    if (!ptr) return false
    const mem = instance.exports.memory.buffer
    const nextHeader = new Float64Array(mem, Number(ptr), 16)
    const nextVectors = new Float32Array(mem, Number(ptr) + 128, chunk * 3)
    kernel = instance.exports
    address = ptr
    header = nextHeader
    vectors = nextVectors
    capacity = size
    return true
  } catch {
    disabled = true
    return false
  }
}
function standard(a, Base, n = 3) {
  return (
    a != null &&
    a.itemSize === n &&
    !a.normalized &&
    a.count * n === a.array?.length &&
    Number.isInteger(a.count) &&
    a.getX === Base.prototype.getX &&
    (n === 1 ||
      (a.array instanceof Float32Array &&
        a.getY === Base.prototype.getY &&
        a.getZ === Base.prototype.getZ &&
        a.setXYZ === Base.prototype.setXYZ))
  )
}
function run(a, op, kind) {
  const values = a.array
  for (let i = 0; i < values.length; i += chunk * 3) {
    const block = values.subarray(i, i + chunk * 3)
    vectors.set(block)
    if (op === 'bounds') kernel.bounds(address, BigInt(block.length / 3))
    else {
      kernel.transform(address, BigInt(block.length / 3), kind)
      block.set(vectors.subarray(0, block.length))
    }
  }
  counters[op]++
}
export function transformAttribute(a, m, kind, Base) {
  if (!a || a.count < 512 || !standard(a, Base)) return false
  if (kind !== 4) {
    const elements = m?.elements
    if (
      !elements ||
      elements.length !== (kind === 1 || kind === 2 ? 9 : 16) ||
      a.array.buffer === elements.buffer
    )
      return false
    if (!reserve(256 * 1024)) return false
    if (elements.length === 16) header.set(elements)
    else for (let j = 0; j < 9; j++) header[j + Math.floor(j / 3)] = elements[j]
  } else if (!reserve(256 * 1024)) return false
  run(a, 'transform', kind)
  return true
}
export function boundAttribute(box, a, Base, Box) {
  if (
    !a ||
    a.count < 512 ||
    !standard(a, Base) ||
    box.constructor !== Box ||
    box.expandByPoint !== Box.prototype.expandByPoint ||
    !reserve(256 * 1024)
  )
    return false
  header.fill(Infinity, 0, 3)
  header.fill(-Infinity, 3, 6)
  run(a, 'bounds')
  box.min.fromArray(header)
  box.max.fromArray(header, 3)
  return true
}
export function vertexNormals(g, Base, Geometry) {
  const pos = g.attributes.position
  const index = g.index
  let normal = g.attributes.normal
  if (
    !pos ||
    pos.count < 512 ||
    !standard(pos, Base) ||
    g.normalizeNormals !== Geometry.prototype.normalizeNormals ||
    g.getAttribute !== Geometry.prototype.getAttribute ||
    (normal && (!standard(normal, Base) || normal.array.buffer === pos.array.buffer))
  )
    return false
  if (
    index &&
    (!standard(index, Base, 1) ||
      !(index.array instanceof Uint16Array || index.array instanceof Uint32Array))
  )
    return false
  const n = pos.count,
    indices = index?.count ?? 0,
    items = index ? indices : n
  if (items % 3 || !reserve(24 * n + 4 * indices)) return false
  const mem = kernel.memory.buffer
  const vertices = new Float32Array(mem, Number(address), n * 3)
  const result = new Float32Array(mem, Number(address) + 12 * n, n * 3)
  vertices.set(pos.array)
  result.fill(0)
  if (index) new Uint32Array(mem, Number(address) + 24 * n, indices).set(index.array)
  if (!kernel.normals(address, BigInt(n), BigInt(items / 3), index ? 1 : 0)) return false
  if (!normal || normal.count !== n) {
    normal = new Base(new Float32Array(3 * n), 3)
    g.setAttribute('normal', normal)
  }
  normal.array.set(result)
  normal.needsUpdate = true
  counters.normals++
  return true
}
