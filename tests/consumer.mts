import * as E from 'reee'
import { WebGPURenderer } from 'reee/webgpu'
import { float } from 'reee/tsl'
import { GLTFLoader } from 'reee/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'reee/examples/jsm/controls/OrbitControls.js'
const scene = new E.Scene()
scene.add(new E.Mesh(new E.SphereGeometry(), new E.MeshPhysicalMaterial()))
const camera = new E.PerspectiveCamera()
const renderer = new WebGPURenderer()
new OrbitControls(camera, renderer.domElement)
new GLTFLoader().load('scene.glb', (asset) => scene.add(asset.scene))
float(1)
