// One 32-float descriptor per instance. Updates are tracked independently
// for each renderer that has uploaded the field.
const layout = {
  base: [0, 16],
  offset: [16, 3],
  scale: [19, 3],
  tint: [22, 3],
  spin: [25, 4],
  pulse: [29, 3]
}
export const fieldClass = (Mesh) =>
  class InstanceField extends Mesh {
    isInstanceField = true
    _compact = true
    time = 0
    frustumCulled = true
    _records = new Set()
    constructor(geometry, material, count) {
      super(geometry, material)
      if (!Number.isSafeInteger(count) || count < 1) throw RangeError('Expected positive integer count')
      Object.defineProperty(this, 'count', { value: count, enumerable: true })
      const data = (this._data = new Float32Array(count * 32))
      const color = material.uniforms.tint?.value
      for (let i = 0; i < data.length; i += 32) {
        data[i] = data[i + 5] = data[i + 10] = data[i + 15] = 1
        data[i + 19] = data[i + 20] = data[i + 21] = 1
        data[i + 22] = color?.x ?? 1
        data[i + 23] = color?.y ?? 1
        data[i + 24] = color?.z ?? 1
      }
    }
    setAt(index, changes) {
      if (!Number.isInteger(index) || index < 0 || index >= this.count)
        throw RangeError('Instance out of range')
      const keys = Object.keys(changes)
      for (const key of keys) {
        if (!Object.hasOwn(layout, key)) throw TypeError('Unknown instance property ' + key)
        const v = changes[key]?.elements ?? changes[key]
        const n = layout[key][1]
        if (v?.length !== n) throw RangeError(key + ' needs ' + n + ' values')
        for (let j = 0; j < n; j++) if (!Number.isFinite(v[j])) throw TypeError('Non-finite ' + key)
      }
      const start = index * 32
      for (const key of keys)
        this._data.set(changes[key].elements ?? changes[key], start + layout[key][0])
      // Pure translation and constant angular velocity need just 32 bytes.
      // Once a general transform appears, upgrade permanently for this field.
      if (this._compact) {
        const a = this._data
        for (let j = 0; j < 12; j++) if (a[start + j] !== (j % 5 === 0 ? 1 : 0)) this._compact = false
        if (
          a[start + 15] !== 1 ||
          a[start + 16] ||
          a[start + 17] ||
          a[start + 18] ||
          a[start + 19] !== 1 ||
          a[start + 20] !== 1 ||
          a[start + 21] !== 1 ||
          a[start + 27] ||
          a[start + 29]
        )
          this._compact = false
      }
      for (const record of this._records) {
        record.lo = Math.min(record.lo, start)
        record.hi = Math.max(record.hi, start + 32)
      }
      return this
    }
    dispose() {
      for (const record of this._records) record.dispose()
    }
  }

// Rotate in local space, then scale about each instance's own centre.
// The radius is derived from the most distant vertex. Projecting the
// ellipsoid onto each frustum plane is conservative even with shear.
export function transform(compact, cull) {
  const attributes = compact
    ? `
layout(location=2) in vec4 originAngle;
layout(location=3) in vec4 rateTint;
#define instanceTint rateTint.yzw
`
    : `
layout(location=2) in mat4 base;
layout(location=6) in vec3 shift;
layout(location=7) in vec3 sizeXYZ;
layout(location=8) in vec3 instanceTint;
layout(location=9) in vec4 spin;
layout(location=10) in vec3 pulse;
`
  return (
    attributes +
    `
uniform mat4 parentView;
uniform float seconds, radius;
mat4 instanceView;
mat3 instanceNormal;
bool outside(vec4 plane) {
  vec3 axis = plane.xyz * mat3(instanceView);
  return dot(plane,instanceView[3]) < -radius*length(axis);
}
bool evaluateInstance() {
  ${
    compact
      ? `
  float angle=originAngle.w+seconds*rateTint.x;
  float c=cos(angle), s=sin(angle);
  instanceView=mat4(parentView[0]*c+parentView[1]*s,parentView[1]*c-parentView[0]*s,
     parentView[2],parentView*vec4(originAngle.xyz,1.));
  `
      : `
  float angle=spin.x+seconds*spin.y;
  if(spin.z!=0.0) angle+=spin.z*sin(spin.w+seconds);
  float c=cos(angle), s=sin(angle);
  mat4 m=parentView*base;
  vec4 x=m[0]*c+m[1]*s, y=m[1]*c-m[0]*s;
  vec4 center=m[3]+x*shift.x+y*shift.y+m[2]*shift.z;
  float sy=sizeXYZ.y;
  if(pulse.x!=0.0) sy+=pulse.x*cos(pulse.y+seconds*pulse.z);
  instanceView=mat4(x*sizeXYZ.x,y*sy,m[2]*sizeXYZ.z,center);
  `
  }
  ${
    cull
      ? `{
    mat4 p=transpose(projectionMatrix);
    if(outside(p[3]+p[0])||outside(p[3]-p[0])||
       outside(p[3]+p[1])||outside(p[3]-p[1])||
       outside(p[3]+p[2])||outside(p[3]-p[2])) return false;
  }`
      : ''
  }
  instanceNormal=transpose(inverse(mat3(instanceView)));
  return true;
}
`
  )
}

function pack(field, packed, first, end) {
  const a = field._data
  for (let i = first; i < end; i += 32) {
    const j = i / 4
    packed[j] = a[i + 12]
    packed[j + 1] = a[i + 13]
    packed[j + 2] = a[i + 14]
    packed[j + 3] = a[i + 25]
    packed[j + 4] = a[i + 26]
    packed[j + 5] = a[i + 22]
    packed[j + 6] = a[i + 23]
    packed[j + 7] = a[i + 24]
  }
}

function uploadField(renderer, field) {
  const gl = renderer.gl,
    g = field.geometry
  if (!renderer.geometries.has(g)) renderer.upload(g)
  const { buffers } = renderer.geometries.get(g)
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  for (let i = 0; i < 2; i++) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[i])
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0)
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[2])
  const descriptor = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, descriptor)
  const compact = field._compact
  const values = compact ? new Float32Array(8 * field.count) : field._data
  if (compact) pack(field, values, 0, field._data.length)
  gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW)
  renderer.info.render.uploadedBytes += values.byteLength
  let loc = 2,
    offset = 0
  for (const size of compact ? [4, 4] : [4, 4, 4, 4, 3, 3, 3, 4, 3]) {
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, compact ? 32 : 128, offset)
    gl.vertexAttribDivisor(loc++, 1)
    offset += size * 4
  }
  const pos = g.attributes.position.array
  let radius = 0
  for (let i = 0; i < pos.length; i += 3)
    radius = Math.max(radius, Math.hypot(pos[i], pos[i + 1], pos[i + 2]))
  const record = {
    compact,
    values,
    g,
    vao,
    descriptor,
    radius,
    lo: Infinity,
    hi: 0,
    dispose() {
      gl.deleteBuffer(descriptor)
      gl.deleteVertexArray(vao)
      field._records.delete(record)
      renderer.fields.delete(field)
      g.listeners.delete(record.dispose)
    }
  }
  field._records.add(record)
  renderer.fields.set(field, record)
  g.listeners.add(record.dispose)
  return record
}

export function drawField(renderer, field, data, offset, program) {
  const {
    gl,
    projection,
    info: { render: stats }
  } = renderer
  let b = renderer.fields.get(field)
  if (b && (b.g !== field.geometry || b.compact !== field._compact)) {
    b.dispose()
    b = null
  }
  b ??= uploadField(renderer, field)
  const u = program.locations
  gl.useProgram(program.p)
  gl.bindVertexArray(b.vao)
  if (b.hi > b.lo) {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.descriptor)
    if (b.compact) pack(field, b.values, b.lo, b.hi)
    const stride = b.compact ? 4 : 1
    const lo = b.lo / stride,
      length = (b.hi - b.lo) / stride
    gl.bufferSubData(gl.ARRAY_BUFFER, lo * 4, b.values, lo, length)
    stats.uploadedBytes += length * 4
    b.lo = Infinity
    b.hi = 0
  }
  gl.uniformMatrix4fv(u.projectionMatrix, false, projection)
  gl.uniformMatrix4fv(u.parentView, false, data, offset, 16)
  gl.uniform1f(u.seconds, field.time)
  if (u.radius) gl.uniform1f(u.radius, b.radius)
  gl.drawElementsInstanced(gl.TRIANGLES, b.g.index.count, gl.UNSIGNED_SHORT, 0, field.count)
  stats.calls++
  stats.triangles += (b.g.index.count / 3) * field.count
}
