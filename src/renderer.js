import { drawField, transform } from './field.js'
function compile(gl, material) {
  const p = gl.createProgram()
  const header = '#version 300 es\nprecision highp float;\n'
  function shader(type, source) {
    const s = gl.createShader(type)
    gl.shaderSource(s, header + source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    gl.attachShader(p, s)
    gl.deleteShader(s)
  }
  shader(
    gl.VERTEX_SHADER,
    `
    #define varying out
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    uniform mat4 projectionMatrix, modelViewMatrix;
    uniform mat3 normalMatrix;
    ` + material.vertexShader
  )
  shader(
    gl.FRAGMENT_SHADER,
    `
    #define varying in
    out vec4 outputColor;
    #define gl_FragColor outputColor
    ` + material.fragmentShader
  )
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
  const locations = {}
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name
    locations[name] = gl.getUniformLocation(p, name)
  }
  return { p, locations }
}

export class WebGLRenderer {
  fields = new Map()
  fieldMaterials = Array.from({ length: 4 }, () => new WeakMap())
  programs = new Map()
  materials = new WeakMap()
  geometries = new Map()
  info = { render: { calls: 0, triangles: 0, uploadedBytes: 0 } }
  projection = new Float32Array(16)
  constructor({
    canvas = document.createElement('canvas'),
    antialias = false,
    alpha = false,
    preserveDrawingBuffer = false
  } = {}) {
    this.domElement = canvas
    const gl = (this.gl = canvas.getContext('webgl2', { antialias, alpha, preserveDrawingBuffer }))
    if (!gl) throw Error('WebGL 2 is unavailable')
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.enable(gl.CULL_FACE)
    gl.clearColor(0, 0, 0, alpha ? 0 : 1)
  }
  getContext() {
    return this.gl
  }
  setSize(w, h, style = true) {
    const c = this.domElement
    c.width = w
    c.height = h
    if (style) {
      c.style.width = w + 'px'
      c.style.height = h + 'px'
    }
    this.gl.viewport(0, 0, w, h)
  }
  setAnimationLoop(fn) {
    cancelAnimationFrame(this.frame)
    const tick = (time) => {
      this.frame = requestAnimationFrame(tick)
      fn(time)
    }
    if (fn) this.frame = requestAnimationFrame(tick)
  }
  upload(g) {
    const gl = this.gl,
      vao = gl.createVertexArray(),
      buffers = []
    gl.bindVertexArray(vao)
    function upload(type, array) {
      const buffer = gl.createBuffer()
      buffers.push(buffer)
      gl.bindBuffer(type, buffer)
      gl.bufferData(type, array, gl.STATIC_DRAW)
    }
    for (const [i, name] of ['position', 'normal'].entries()) {
      upload(gl.ARRAY_BUFFER, g.attributes[name].array)
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 0, 0)
    }
    upload(gl.ELEMENT_ARRAY_BUFFER, g.index.array)
    const dispose = () => {
      for (const b of buffers) gl.deleteBuffer(b)
      gl.deleteVertexArray(vao)
      this.geometries.delete(g)
      g.listeners.delete(dispose)
    }
    g.listeners.add(dispose)
    this.geometries.set(g, { vao, dispose, buffers })
    return vao
  }
  program(m) {
    const key = m.vertexShader + '\0' + m.fragmentShader
    if (!this.programs.has(key)) this.programs.set(key, compile(this.gl, m))
    const program = this.programs.get(key)
    this.materials.set(m, program)
    return program
  }
  render(scene, camera) {
    const gl = this.gl,
      stats = this.info.render
    stats.calls = stats.triangles = stats.uploadedBytes = 0
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    this.projection.set(camera.projectionMatrix.elements)
    let last, bound, lastTint
    scene.draw(camera, (mesh, data, offset) => {
      const m = mesh.material,
        g = mesh.geometry
      if (mesh.isInstanceField) {
        const variant = (mesh._compact ? 2 : 0) + (mesh.frustumCulled ? 1 : 0)
        const cache = this.fieldMaterials[variant]
        let program = cache.get(m)
        if (!program) {
          const key = 'field:' + variant + m.vertexShader + '\0' + m.fragmentShader
          if (!this.programs.has(key)) this.programs.set(key, instanceProgram(gl, m, mesh))
          program = this.programs.get(key)
          cache.set(m, program)
        }
        drawField(this, mesh, data, offset, program)
        last = bound = lastTint = null
        return
      }
      const { p, locations: u } = this.materials.get(m) ?? this.program(m)
      if (last !== p) {
        gl.useProgram(p)
        gl.uniformMatrix4fv(u.projectionMatrix, false, this.projection)
        last = p
        lastTint = null
      }
      if (bound !== g) {
        gl.bindVertexArray(this.geometries.get(g)?.vao ?? this.upload(g))
        bound = g
      }
      gl.uniformMatrix4fv(u.modelViewMatrix, false, data, offset, 16)
      if (u.normalMatrix) gl.uniformMatrix3fv(u.normalMatrix, false, data, offset + 16, 9)
      for (const name in m.uniforms) {
        const v = m.uniforms[name].value
        if (name === 'tint' && typeof v !== 'number') {
          if (v !== lastTint) gl.uniform3f(u[name], v.x, v.y, v.z)
          lastTint = v
        } else if (typeof v === 'number') gl.uniform1f(u[name], v)
        else gl.uniform3f(u[name], v.x, v.y, v.z)
      }
      gl.drawElements(gl.TRIANGLES, g.index.count, gl.UNSIGNED_SHORT, 0)
      stats.calls++
      stats.triangles += g.index.count / 3
    })
    gl.bindVertexArray(null)
  }
  dispose() {
    this.setAnimationLoop(null)
    for (const field of this.fields.values()) field.dispose()
    this.fieldMaterials = Array.from({ length: 4 }, () => new WeakMap())
    for (const g of this.geometries.values()) g.dispose()
    for (const { p } of this.programs.values()) this.gl.deleteProgram(p)
    this.programs.clear()
    this.materials = new WeakMap()
  }
}

// Opt-in renderer for opaque geometry that may be reordered. Each geometry
// must use one compatible shader pair. Per-instance tint travels as a flat
// varying. This path keeps the exact position and lighting expressions.
function instanceProgram(gl, material, field = false) {
  const declaration = /uniform\s+vec3\s+tint\s*;/
  const start = /void\s+main\s*\(\s*\)\s*\{/
  const tint = declaration.test(material.fragmentShader)
  if (
    !start.test(material.vertexShader) ||
    (!field && !tint) ||
    Object.keys(material.uniforms).join() !== (tint ? 'tint' : '')
  )
    throw Error('Instanced materials support only an optional vec3 tint uniform')
  const vertexShader =
    (field
      ? transform(field._compact, field.frustumCulled)
      : `
    layout(location=2) in mat4 instanceView;
    layout(location=6) in mat3 instanceNormal;
    layout(location=9) in vec3 instanceTint;`) +
    `
    flat out vec3 tint;
    #define modelViewMatrix instanceView
    #define normalMatrix instanceNormal
  ` +
    material.vertexShader.replace(
      start,
      '$& tint=instanceTint;' +
        (field ? 'if(!evaluateInstance()){gl_Position=vec4(2.,2.,2.,1.);return;}' : '')
    )
  const fragmentShader = material.fragmentShader.replace(declaration, 'flat in vec3 tint;')
  return compile(gl, { vertexShader, fragmentShader })
}

export class BatchedRenderer extends WebGLRenderer {
  createBatch(g, m) {
    const gl = this.gl,
      vao = this.upload(g)
    const key = m.vertexShader + '\0' + m.fragmentShader
    if (!this.programs.has(key)) this.programs.set(key, instanceProgram(gl, m))
    const instance = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, instance)
    for (let i = 0; i < 8; i++) {
      const offset = i < 4 ? i * 4 : 16 + 3 * (i - 4)
      gl.enableVertexAttribArray(i + 2)
      gl.vertexAttribPointer(i + 2, i < 4 ? 4 : 3, gl.FLOAT, false, 112, offset * 4)
      gl.vertexAttribDivisor(i + 2, 1)
    }
    const record = this.geometries.get(g)
    record.buffers.push(instance)
    return (record.batch = {
      vao,
      instance,
      program: this.programs.get(key),
      vs: m.vertexShader,
      fs: m.fragmentShader,
      data: new Float32Array(28 * 64),
      size: 0
    })
  }
  render(scene, camera) {
    const gl = this.gl,
      stats = this.info.render
    stats.calls = stats.triangles = stats.uploadedBytes = 0
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    this.projection.set(camera.projectionMatrix.elements)
    for (const entry of this.geometries.values()) entry.batch.size = 0
    scene.draw(camera, (mesh, values, offset) => {
      const m = mesh.material,
        g = mesh.geometry
      if (mesh.isInstanceField) throw Error('Use WebGLRenderer for InstanceField')
      const b = this.geometries.get(g)?.batch ?? this.createBatch(g, m)
      if (b.vs !== m.vertexShader || b.fs !== m.fragmentShader)
        throw Error('Use one shader pair per batched geometry')
      const at = b.size++ * 28
      if (at === b.data.length) {
        const larger = new Float32Array(at * 2)
        larger.set(b.data)
        b.data = larger
      }
      const data = b.data
      for (let j = 0; j < 25; j++) data[at + j] = values[offset + j]
      const tint = m.uniforms.tint.value
      data[at + 25] = tint.x
      data[at + 26] = tint.y
      data[at + 27] = tint.z
    })
    for (const [g, { batch: b }] of this.geometries) {
      if (!b.size) continue
      gl.useProgram(b.program.p)
      gl.uniformMatrix4fv(b.program.locations.projectionMatrix, false, this.projection)
      gl.bindVertexArray(b.vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, b.instance)
      gl.bufferData(gl.ARRAY_BUFFER, b.data, gl.STREAM_DRAW, 0, b.size * 28)
      gl.drawElementsInstanced(gl.TRIANGLES, g.index.count, gl.UNSIGNED_SHORT, 0, b.size)
      stats.calls++
      stats.triangles += (g.index.count / 3) * b.size
    }
    gl.bindVertexArray(null)
  }
}
