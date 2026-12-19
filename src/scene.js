// All variants run this exact scene, animation and shader pair.
const vertexShader = `
varying vec3 vN;
varying vec3 vP;
void main(){
  vec4 p = modelViewMatrix * vec4(position,1.0);
  vP = p.xyz;
  vN = normalMatrix * normal;
  gl_Position = projectionMatrix * p;
}`
const fragmentShader = `
varying vec3 vN;
varying vec3 vP;
uniform vec3 tint;
void main(){
  vec3 n=normalize(vN), eye=normalize(-vP);
  vec3 key=normalize(vec3(-0.45,0.82,0.54));
  vec3 fill=normalize(vec3(0.7,-0.5,0.7));
  float rim=pow(1.0-max(0.0,dot(n,eye)),3.0);
  float shine=pow(max(0.0,dot(n,normalize(key+eye))),42.0);
  float side=pow(max(0.0,dot(n,normalize(fill+eye))),16.0);
  vec3 col=tint*(0.39+0.69*max(0.0,dot(n,key))+0.27*max(0.0,dot(n,fill)));
  col+=rim*(0.25*tint+vec3(0.13,0.13,0.17))+0.65*shine+0.24*side;
  col*=clamp(1.24+0.024*vP.z,0.68,1.05);
  gl_FragColor=vec4(col,1.0);
}`

const palette = [
  [255, 109, 42],
  [255, 166, 63],
  [255, 73, 102],
  [217, 80, 252],
  [116, 92, 255],
  [63, 155, 255],
  [100, 231, 236],
  [125, 102, 255],
  [251, 72, 151]
]
function gradient(E, t, boost) {
  const x = t * palette.length,
    i = Math.floor(x)
  const rgb = palette[i].map((c, j) => c + (palette[(i + 1) % palette.length][j] - c) * (x - i))
  return new E.Vector3(...rgb.map((c) => (c + (255 - c) * boost) / 255))
}

export function makeScene(E, count, aspect = 1) {
  const scene = new E.Scene(),
    camera = new E.PerspectiveCamera(36, aspect, 0.1, 100)
  const root = new E.Group()
  scene.add(root)
  const layers = count / 3,
    parts = [],
    materials = []
  const plate = new E.BoxGeometry(1.35, 0.7, 12 / layers)
  const pearl = new E.SphereGeometry(0.097, 12, 8)
  const addMesh = (parent, g, color, instances) => {
    const mat = new E.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { tint: { value: color } }
    })
    materials.push(mat)
    const m = instances ? new E.InstanceField(g, mat, instances) : new E.Mesh(g, mat)
    m.frustumCulled = false
    parent.add(m)
    return m
  }
  const anchors = E.gpuMode ? new E.Group() : root
  const plates = E.gpuMode && addMesh(root, plate, new E.Vector3(), layers)
  const beads = E.gpuMode && addMesh(root, pearl, new E.Vector3(), layers * 2)
  for (let i = 0; i < layers; i++) {
    const f = i / layers,
      u = f * Math.PI * 2
    // A trefoil with a local frame aligned to its analytic tangent.
    const a = new E.Group(),
      roll = new E.Group()
    const { sin, cos, hypot, atan2 } = Math
    a.position.set(sin(u) + 2 * sin(2 * u), cos(u) - 2 * cos(2 * u), -1.32 * sin(3 * u))
    const dx = cos(u) + 4 * cos(2 * u),
      dy = -sin(u) + 4 * sin(2 * u),
      dz = -3.96 * cos(3 * u)
    a.rotation.set(atan2(-dy, dz), atan2(dx, hypot(dy, dz)), 0)
    anchors.add(a)
    if (E.gpuMode) continue
    a.add(roll)
    const box = addMesh(roll, plate, gradient(E, f, 0))
    const dot = gradient(E, f, 0.35)
    for (const sign of [-1, 1]) {
      const bead = addMesh(roll, pearl, dot)
      bead.position.x = sign * 0.86
      bead.scale.multiplyScalar(Math.min(1.3, 124 / layers))
    }
    parts.push({ roll, box, u })
  }
  if (E.gpuMode) {
    anchors.updateMatrixWorld()
    const size = Math.min(1.3, 124 / layers)
    const rgb = (v) => [v.x, v.y, v.z]
    anchors.children.forEach((a, i) => {
      const f = i / layers,
        u = f * Math.PI * 2
      const common = { base: a.matrix, spin: [3 * u, 0.64, 0.35, 5 * u] }
      plates.setAt(i, {
        ...common,
        tint: rgb(gradient(E, f, 0)),
        scale: [1, 0.94, 1],
        pulse: [0.22, 4 * u, -1.6]
      })
      const tint = rgb(gradient(E, f, 0.35))
      for (let j = 0; j < 2; j++)
        beads.setAt(i * 2 + j, {
          ...common,
          tint,
          offset: [j ? 0.86 : -0.86, 0, 0],
          scale: [size, size, size]
        })
    })
  }
  function animate(seconds, yaw = 0, pitch = 0) {
    root.rotation.set(
      0.24 * Math.sin(seconds * 0.43) + pitch,
      0.32 * Math.sin(seconds * 0.57) + yaw,
      0.39 + seconds * 0.12
    )
    root.position.y = 0.16
    if (E.gpuMode) plates.time = beads.time = seconds
    for (const { roll, box, u } of parts) {
      roll.rotation.z = u * 3 + seconds * 0.64 + 0.35 * Math.sin(5 * u + seconds)
      box.scale.y = 0.94 + 0.22 * Math.cos(4 * u - 1.6 * seconds)
    }
  }
  function resize(aspect) {
    camera.aspect = aspect
    camera.position.z = 13.45 / Math.min(1, aspect)
    camera.updateProjectionMatrix()
  }
  resize(aspect)
  animate(0)
  return {
    scene,
    camera,
    animate,
    resize,
    dispose() {
      plate.dispose()
      pearl.dispose()
      for (const m of materials) m.dispose()
    }
  }
}

export function makeRenderer(E, canvas, antialias) {
  const renderer = new E.WebGLRenderer({ canvas, alpha: true, antialias })
  renderer.sortObjects = false
  return renderer
}
