// Bundle this entry as ESM. The embedded Rattle core needs no external requests.
import bytes from '../build/engine.wasm'
import simd from '../build/simd.wasm'
import { createRattle } from './rattle.js'
export const {
  Vector3,
  Matrix4,
  Object3D,
  Group,
  Scene,
  PerspectiveCamera,
  BoxGeometry,
  SphereGeometry,
  Mesh,
  InstanceField,
  ShaderMaterial,
  MeshNormalMaterial,
  MeshBasicMaterial,
  WebGLRenderer,
  BatchedRenderer
} = await createRattle(bytes, WebAssembly.validate(simd) ? simd : undefined)
