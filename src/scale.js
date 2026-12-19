const width = 640,
  height = 480
const fragmentShader = 'void main(){ gl_FragColor=vec4(.28,.65,.95,1.); }'

function grid(E, count, mode) {
  const renderer = new E.WebGLRenderer({ alpha: true })
  renderer.setSize(width, height, false)
  const gl = renderer.getContext()
  const scene = new E.Scene(),
    camera = new E.PerspectiveCamera(60, width / height, 0.1, 100)
  camera.position.z = Math.sqrt(3)
  const cols = Math.ceil(Math.sqrt((count * width) / height)),
    rows = Math.ceil(count / cols)
  const pitch = 1.95 / rows,
    size = pitch * 0.67
  const geometry = new E.BoxGeometry(size, size, size)
  const uniform = { value: 0 }
  const gpu = mode === 'shader'
  const reee = mode === 'reee'
  const vertexShader = reee
    ? 'void main(){gl_Position=projectionMatrix*(modelViewMatrix*vec4(position,1.));}'
    : gpu
      ? `attribute vec2 motion;
    uniform float seconds;
    void main(){
      float a=motion.x+motion.y*seconds;
      float c=cos(a),s=sin(a);
      vec3 p=vec3(mat2(c,s,-s,c)*position.xy,position.z);
      gl_Position=projectionMatrix*(modelViewMatrix*(instanceMatrix*vec4(p,1.)));
    }`
      : 'void main(){gl_Position=projectionMatrix*(modelViewMatrix*(instanceMatrix*vec4(position,1.)));}'
  const material = new E.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: gpu ? { seconds: uniform } : {}
  })
  const cubes = reee
    ? new E.InstanceField(geometry, material, count)
    : new E.InstancedMesh(geometry, material, count)
  cubes.frustumCulled = false
  scene.add(cubes)
  const motion = new Float32Array(count * 2)
  const matrix = reee ? new E.Matrix4().elements : cubes.instanceMatrix.array
  for (let i = 0; i < count; i++) {
    const at = reee ? 0 : i * 16
    matrix[at + 12] = ((i % cols) - (cols - 1) / 2) * pitch
    matrix[at + 13] = (Math.floor(i / cols) - (rows - 1) / 2) * pitch
    motion[2 * i] = (i % 137) * 0.043
    motion[2 * i + 1] = 0.4 + (i % 29) * 0.05
    if (reee) cubes.setAt(i, { base: matrix, spin: [motion[2 * i], motion[2 * i + 1], 0, 0] })
  }
  if (gpu) geometry.setAttribute('motion', new E.InstancedBufferAttribute(motion, 2))
  else if (!reee) cubes.instanceMatrix.setUsage(E.DynamicDrawUsage)
  const pixel = new Uint8Array(4)
  return {
    gl,
    renderer,
    sample(t, image = pixel) {
      const start = performance.now()
      if (reee) cubes.time = t
      else if (gpu) uniform.value = t
      else {
        for (let i = 0; i < count; i++) {
          const a = motion[2 * i] + motion[2 * i + 1] * t,
            c = Math.cos(a),
            s = Math.sin(a),
            o = 16 * i
          matrix[o] = matrix[o + 5] = c
          matrix[o + 1] = s
          matrix[o + 4] = -s
        }
        cubes.instanceMatrix.needsUpdate = true
      }
      renderer.render(scene, camera)
      const submit = performance.now() - start
      const full = image !== pixel
      gl.readPixels(0, 0, full ? width : 1, full ? height : 1, gl.RGBA, gl.UNSIGNED_BYTE, image)
      return [submit, performance.now() - start]
    },
    dispose() {
      cubes.dispose()
      geometry.dispose()
      material.dispose()
      renderer.dispose()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}

export async function scale(reee, three, count) {
  const runs = [grid(reee, count, 'reee'), grid(three, count, 'three'), grid(three, count, 'shader')]
  const keys = ['reee', 'three', 'shader']
  const gl = runs[0].gl,
    ext = gl.getExtension('WEBGL_debug_renderer_info')
  const device = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
  const checks = [],
    samples = Object.fromEntries(keys.map((k) => [k, { submit: [], frame: [] }]))
  function verify(t) {
    const images = runs.map((r) => {
      const img = new Uint8Array(width * height * 4)
      r.sample(t, img)
      const info = r.renderer.info.render
      if (info.calls !== 1 || info.triangles !== count * 12 || r.gl.getError())
        throw Error('Invalid instanced frame')
      return img
    })
    for (const i of [0, 2]) {
      let changed = 0,
        covered = 0
      for (let j = 0; j < images[1].length; j += 4) {
        if (images[i][j + 3]) covered++
        for (let c = 0; c < 4; c++)
          if (Math.abs(images[i][j + c] - images[1][j + c]) > 2) {
            changed++
            break
          }
      }
      if (covered < 5000 || changed > width * height * 0.005)
        throw Error('Invalid image ' + JSON.stringify({ count, changed, covered }))
      checks.push({ engine: keys[i], t, changed, covered })
    }
  }
  try {
    verify(0)
    verify(0.8)
    for (let i = 0; i < 12; i++) for (const r of runs) r.sample(i / 60)
    for (let block = 0; block < 6; block++) {
      const order = [0, 1, 2].map((i) => (i + block) % 3)
      if (block >= 3) order.reverse()
      for (const i of order) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
        const data = samples[keys[i]]
        for (let j = 0; j < 6; j++) {
          const [submit, frame] = runs[i].sample((block * 6 + j) / 30)
          data.submit.push(submit)
          data.frame.push(frame)
        }
      }
    }
    verify(1.3)
    if (runs[0].renderer.info.render.uploadedBytes !== 0) throw Error('Unexpected descriptor upload')
    return { device, checks, samples }
  } finally {
    for (const r of runs) r.dispose()
  }
}
