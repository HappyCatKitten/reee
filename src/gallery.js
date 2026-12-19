import * as E from 'reee'
import { OrbitControls } from 'reee/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'reee/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'reee/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'reee/addons/postprocessing/RenderPass.js'
import { OutputPass } from 'reee/addons/postprocessing/OutputPass.js'
import { geometryStats } from 'reee/kernels'

const $ = (q) => document.querySelector(q)
function start() {
  const renderer = new E.WebGLRenderer({ canvas: $('canvas'), antialias: true })
  renderer.toneMapping = E.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = E.PCFShadowMap
  const scene = new E.Scene()
  const camera = new E.PerspectiveCamera(36, 1, 0.1, 65)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.enablePan = false
  controls.minDistance = 5
  controls.maxDistance = 36
  controls.maxPolarAngle = Math.PI * 0.51
  const reset = () => {
    camera.position.set(1, 1.9, 10.45 / Math.min(1, camera.aspect))
    controls.target.set(0, -0.18, 0)
    controls.update()
  }
  const studio = new RoomEnvironment()
  const pmrem = new E.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(studio, 0.04).texture
  scene.environmentIntensity = 0.88
  studio.dispose()
  pmrem.dispose()
  const background = new E.Color(0x161923)
  scene.background = background
  scene.fog = new E.FogExp2(background, 0.033)
  const key = new E.SpotLight(0xffe6ce, 280, 28, 0.58, 0.68)
  key.position.set(4, 7, 3)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.normalBias = 0.018
  scene.add(key)
  const rim = new E.PointLight(0x929dff, 72)
  rim.position.set(-3.3, 1.6, -2)
  scene.add(rim)
  const floor = new E.Mesh(
    new E.PlaneGeometry(95, 95),
    new E.MeshStandardMaterial({ color: 0x151822, roughness: 0.7, metalness: 0.6 })
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -2.49
  floor.receiveShadow = true
  scene.add(floor)
  function plinth(y, r, h, color, metalness) {
    const g = new E.CylinderGeometry(r, r, h, 192)
    const m = new E.MeshStandardMaterial({ color, roughness: 0.28, metalness })
    const part = new E.Mesh(g, m)
    part.position.y = y
    part.receiveShadow = part.castShadow = true
    scene.add(part)
  }
  plinth(-2.39, 2.38, 0.19, 0x1c1c25, 0.82)
  plinth(-2.292, 2.37, 0.022, 0xd18c52, 0.94)
  plinth(-2.235, 2.38, 0.096, 0x252835, 0.7)

  class Loop extends E.Curve {
    getPoint(t, out = new E.Vector3()) {
      const a = t * Math.PI * 2
      const r = 1.27 + 0.54 * Math.cos(3 * a)
      return out.set(r * Math.cos(2 * a), r * Math.sin(2 * a), 0.77 * Math.sin(3 * a))
    }
  }
  const path = new Loop()
  const phases = 156
  const frames = path.computeFrenetFrames(phases, true)
  const body = new E.Group()
  body.rotation.z = 0.51
  scene.add(body)
  const finish = new E.MeshPhysicalMaterial({
    color: 0xff733a,
    roughness: 0.24,
    metalness: 0.78,
    clearcoat: 1,
    clearcoatRoughness: 0.16
  })
  const round = new E.TorusGeometry(0.343, 0.047, 16, 72)
  round.computeVertexNormals()
  round.computeBoundingBox()
  const rings = new E.InstancedMesh(round, finish, phases)
  const matrix = new E.Matrix4()
  for (let i = 0; i < phases; i++) {
    matrix.makeBasis(frames.normals[i], frames.binormals[i], frames.tangents[i])
    matrix.setPosition(path.getPointAt(i / phases))
    rings.setMatrixAt(i, matrix)
  }
  rings.castShadow = rings.receiveShadow = true
  body.add(rings)
  const skin = new E.TubeGeometry(path, 512, 0.3, 48, true)
  skin.computeVertexNormals()
  const insert = new E.Mesh(
    skin,
    new E.MeshPhysicalMaterial({ color: 0x232038, metalness: 0.72, roughness: 0.3 })
  )
  body.add(insert)
  const composer = new EffectComposer(
    renderer,
    new E.WebGLRenderTarget(1, 1, { type: E.HalfFloatType, samples: 4 })
  )
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(new OutputPass())
  const resize = () => {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(innerWidth, innerHeight)
    composer.setSize(innerWidth, innerHeight)
    reset()
  }
  resize()
  window.addEventListener('resize', resize)
  const paints = [...document.querySelectorAll('[data-paint]')]
  function paint(button) {
    for (const el of paints) el.setAttribute('aria-pressed', String(el === button))
    finish.color.set(button.style.getPropertyValue('--swatch'))
    $('h1').textContent = button.dataset.paint
  }
  for (const button of paints) button.onclick = () => paint(button)
  const ray = new E.Raycaster()
  let origin
  renderer.domElement.addEventListener('pointerdown', (e) => {
    origin = [e.clientX, e.clientY]
  })
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!origin || Math.hypot(origin[0] - e.clientX, origin[1] - e.clientY) > 4) return
    ray.setFromCamera(
      new E.Vector2((2 * e.clientX) / innerWidth - 1, 1 - (2 * e.clientY) / innerHeight),
      camera
    )
    if (ray.intersectObject(rings).length)
      paint(paints[(paints.indexOf($('[aria-pressed=true]')) + 1) % paints.length])
  })
  let moving = !matchMedia('(prefers-reduced-motion: reduce)').matches,
    warm = false,
    previous = 0
  $('#reset').onclick = () => {
    reset()
    body.rotation.set(0, 0, 0.51)
  }
  $('#lights').onclick = () => {
    warm = !warm
    rim.color.set(warm ? 0xff5842 : 0x929dff)
    $('#lights').textContent = warm ? 'Cool light' : 'Warm light'
  }
  const label = () => ($('#spin').textContent = moving ? 'Pause' : 'Play')
  label()
  $('#spin').onclick = () => {
    moving = !moving
    label()
  }
  const stats = geometryStats()
  $('output').textContent =
    'WebGL 2  ·  ' + phases + ' rings  ·  ' + (stats.normals ? 'Rattle geometry' : 'JS geometry')
  renderer.setAnimationLoop((ms) => {
    if (moving) body.rotation.y += Math.min(0.06, (ms - previous) / 1000) * 0.26
    previous = ms
    controls.update()
    composer.render()
  })
}
try {
  start()
} catch (e) {
  $('#status').textContent = e.message
  throw e
}
