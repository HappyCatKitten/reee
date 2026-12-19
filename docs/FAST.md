# Reee fast renderer

The v0.3 engine lives at `reee/fast` in v0.4. Use this entry for the specialized rendering path. The default `reee` entry retains the full r187 API. Keep objects from these two engines separate.

## Use the fast renderer

Copy `reee-fast.mjs` and the notices from the release next to your HTML. Serve the folder over HTTP. The module automatically selects the SIMD kernels where available.

```html
<!doctype html>
<title>Reee</title>
<body>
<script type="module">
  import * as E from './reee-fast.mjs'

  const scene = new E.Scene()
  const camera = new E.PerspectiveCamera(54, 4 / 3, 0.1, 100)
  camera.position.z = 5
  const renderer = new E.WebGLRenderer({ antialias: true })
  renderer.setSize(640, 480)
  document.body.appendChild(renderer.domElement)

  const field = new E.InstanceField(
    new E.BoxGeometry(1, 0.4, 0.4), new E.MeshNormalMaterial(), 3
  )
  const base = new E.Matrix4()
  for (let i = 0; i < field.count; i++) {
    base.elements[12] = (i - 1) * 1.6
    field.setAt(i, { base, spin: [0, 1 + i, 0, 0] })
  }
  scene.add(field)
  renderer.setAnimationLoop(ms => {
    field.time = ms / 1000
    renderer.render(scene, camera)
  })
</script>
</body>
```

For individual objects, use `new E.Mesh(geometry, material)` and change `mesh.position`, `mesh.rotation` and `mesh.scale` with `.set(x, y, z)` or individual components. Add a `Group` to move children together. Read the [trefoil source](../src/scene.js) for both approaches.

## GPU animation API

`InstanceField(geometry, material, count)` represents many copies as one scene node. `field.setAt(index, changes)` copies only the supplied properties. Set `field.time` in seconds. Use radians for angles and positive scales.

| Property | Values | Meaning |
|---|---|---|
| `base` | Matrix4 or 16 numbers | Column-major local affine transform. Defaults to identity. |
| `spin` | [angle, speed, amplitude, phase] | Z rotation by `angle + speed*t + amplitude*sin(phase+t)`. |
| `offset` | [x, y, z] | Displacement in the rotating local frame. |
| `scale` | [x, y, z] | Per-axis scale, initially one. |
| `pulse` | [amplitude, phase, frequency] | Adds `amplitude*cos(phase+frequency*t)` to Y scale. |
| `tint` | [r, g, b] | RGB components in [0, 1]. Initially copied from the material. |

Translation and constant spin use **32 bytes per instance on the GPU**. Adding a general transform switches the field to a 128-byte format. CPU staging uses 128 bytes per instance in both modes. Edits upload the span from the first changed instance to the last. Changing time alone requires no instance buffer upload. Read `renderer.info.render` for submitted calls, triangles and instance bytes uploaded.

GPU frustum checks are on by default for fields. The vertex shader rejects out-of-view bounds before shading. Submitted counts still include those instances. Set `field.frustumCulled = false` for an entirely visible field or a shader that displaces vertices outside the geometry bounds. Release field buffers with `field.dispose()`, shared geometry with `geometry.dispose()` and renderer resources with `renderer.dispose()`.

## Fast renderer scope

The optional `reee/fast` build covers the core rendering subset of the Three.js API. It supports opaque indexed boxes and spheres, XYZ Euler transforms, a perspective camera, groups, visibility, basic RGB and normal materials, and custom shaders. For asset loaders, textures, PBR lighting, shadows, skinning, picking or WebGPU, use the main entry. A graph holds 32,768 nodes. A field uses one node regardless of instance count. Spheres are limited to 65,536 vertices.

- [Rattle kernels](../src/core/engine.rt) implement transforms, projection, camera inversion, normal matrices and geometry generation. [WebAssembly SIMD](../src/core/simd.wat) accelerates matrix propagation and view packing. The [native AVX comparison](../src/native/world.S) runs separately on Linux.
- [Scene graph](../src/rattle.js) tracks changed transforms and caches one active graph plus a standalone camera. Re-read matrix views after switching roots or editing the hierarchy. Keep camera scale at one.
- [WebGLRenderer](../src/renderer.js) handles ordinary meshes and [GPU fields](../src/field.js). Ordinary custom materials support float and vec3 uniforms. Fields allow a single optional fragment uniform named `vec3 tint`. Use the built-in matrix names and a `void main()` vertex entry point.
- `BatchedRenderer` is a separate option for reorderable opaque meshes. It needs one compatible shader pair per geometry and a single vec3 tint uniform. Use `WebGLRenderer` for fields.
- [Trefoil](../src/benchmark.js) and [scale](../src/scale.js) share camera, motion and geometry within each workload. The GPU and CPU versions evaluate the same motion in different places. The fast module has no Three.js dependency.
