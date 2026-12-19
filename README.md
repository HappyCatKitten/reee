![Reee — Rattle, WebAssembly and WebGL 2](docs/reee.svg)

# Reee

Reee is a small 3D engine for the browser with a Three.js-style scene graph. [Rattle](https://github.com/anthropics/rattle) handles scene math and mesh generation through WebAssembly. WebGL 2 animates repeated objects on the GPU. The standalone engine is one JavaScript module with the Wasm embedded. It runs without Three.js.

[**Download Reee v0.3.0**](https://github.com/HappyCatKitten/reee/releases/tag/v0.3.0) · [Benchmark report](docs/BENCHMARK.md) · [10,000-blade example](examples/field.html) · [Build from source](#build-and-test)

## Try it offline

Download the release ZIP, extract it, then open either HTML file in a WebGL 2 browser.

- **Blades.html** animates 10,000 objects in one draw. Once the GPU has the initial data, the counter should read zero instance bytes uploaded as the animation plays.
- **Reee.html** compares six renderers on a trefoil knot. Drag to orbit, pause a pose, change the mesh count, or switch between engines. **Run benchmark** measures all six at the selected size. **Scale test** compares three single-draw implementations up to 100,000 cubes. Each test has its own JSON export. Refreshing restores the recorded measurements.

## How fast is it?

At **1,536 animated meshes**, Reee GPU took **2.155 ms** per frame, down **30.2%** from Three.js r187 at **3.087 ms** and **47.7%** from the original Rattle prototype at **4.117 ms**. All three drew 178,176 triangles. Reee GPU drew the plates and beads in two batches. Three.js and the prototype made 1,536 calls. With the same one-draw-per-mesh strategy as Three.js, Reee SIMD took **2.580 ms**, a **16.4%** reduction.

### One draw on each engine

The second test isolates a different question. What happens when all engines already use instancing? The CPU baseline updates Three.js instance matrices each frame. The GPU baseline uses Three.js with a custom vertex shader and static matrices. Reee uses its built-in compact instance format.

| Spinning cubes | Reee GPU | Three.js CPU updates | Time saved | Three.js GPU shader | Time saved |
|---:|---:|---:|---:|---:|---:|
| 1,536 | 0.648 ms | 1.197 ms | 45.9% | 0.867 ms | 25.4% |
| 10,000 | 1.070 ms | 2.693 ms | 60.3% | 1.313 ms | 18.5% |
| 50,000 | 2.015 ms | 7.138 ms | 71.8% | 2.945 ms | 31.6% |
| 100,000 | **4.127 ms** | 14.945 ms | **72.4%** | 5.312 ms | **22.3%** |

These are pooled medians from three trials in Chrome 153 on Linux, using an i7-13620H and Intel Mesa RPL-P graphics. Frames include animation, drawing and synchronous one-pixel readback at 640 × 480. Percentages use unrounded elapsed times. At 100,000 cubes the Reee trial medians ranged from 2.512 to 5.137 ms. Results depend on the driver, hardware, workload and shader implementation. A different Three.js shader or buffer layout can change the comparison.

All 252 image comparisons passed. The trefoil GPU path had at most two pixels per frame differing from Three.js by more than two channel levels. See [method and P95](docs/BENCHMARK.md), [trefoil samples](docs/results.json) and [scale samples](docs/scale.json).

## Use Reee in a page

Copy `reee.mjs` and the notices from the release next to your HTML. Serve the folder over HTTP. The module automatically selects the SIMD kernels where available.

```html
<!doctype html>
<title>Reee</title>
<body>
<script type="module">
  import * as E from './reee.mjs'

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

For individual objects, use `new E.Mesh(geometry, material)` and change `mesh.position`, `mesh.rotation` and `mesh.scale` with `.set(x, y, z)` or individual components. Add a `Group` to move children together. Read the [trefoil source](src/scene.js) for both approaches.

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

## Scope and implementation

This release covers the core rendering subset of the Three.js API. It supports opaque indexed boxes and spheres, XYZ Euler transforms, a perspective camera, groups, visibility, basic RGB and normal materials, and custom shaders. It omits audio, asset loaders, textures, PBR lighting, shadows, skinning, picking and WebGPU. A graph holds 32,768 nodes. A field uses one node regardless of instance count. Spheres are limited to 65,536 vertices.

- [Rattle kernels](src/core/engine.rt) implement transforms, projection, camera inversion, normal matrices and geometry generation. [WebAssembly SIMD](src/core/simd.wat) accelerates matrix propagation and view packing. The [native AVX comparison](src/native/world.S) runs separately on Linux.
- [Scene graph](src/rattle.js) tracks changed transforms and caches one active graph plus a standalone camera. Re-read matrix views after switching roots or editing the hierarchy. Keep camera scale at one.
- [WebGLRenderer](src/renderer.js) handles ordinary meshes and [GPU fields](src/field.js). Ordinary custom materials support float and vec3 uniforms. Fields allow a single optional fragment uniform named `vec3 tint`. Use the built-in matrix names and a `void main()` vertex entry point.
- `BatchedRenderer` is a separate option for reorderable opaque meshes. It needs one compatible shader pair per geometry and a single vec3 tint uniform. Use `WebGLRenderer` for fields.
- [Trefoil](src/benchmark.js) and [scale](src/scale.js) share camera, motion and geometry within each workload. The GPU and CPU versions evaluate the same motion in different places. Three.js is a development dependency used for the tests and comparison viewer.

## Build and test

The release includes prebuilt browser files. To rebuild from source, use x86-64 Linux with AVX2, Node.js (tested on 26.7.0), npm, Bash, curl, tar, sha256sum and Bubblewrap with user namespaces enabled. Chrome needs WebGL 2 and Wasm SIMD for the full comparison. The optional native test also uses GCC and taskset.

```sh
npm ci
npx playwright install chromium
npm run build
npm test
npm run bench
npm run scale
npm run native
npm run report
npm run package
npm run preview
npm run dev
```

- The build downloads the two pinned tool archives into `.deps/`, checks their SHA-256 digests and runs compilation inside Bubblewrap. [setup.sh](scripts/setup.sh) gives the release URLs and digests. The scripts pin the native compiler binary separately.
- [build.sh](scripts/build.sh) runs the Rattle compiler to MIR and the community WebAssembly backend, exports seven named kernels, removes the command entry point and optimizes with Binaryen. The script also builds the SIMD module from WebAssembly text.
- Tests package the module and check numeric parity, scene behavior and standalone cube rendering. The benchmark replaces [results.json](docs/results.json) after all trials succeed. The scale test updates [scale.json](docs/scale.json). The native test replaces docs/native.json. The report script checks the stored statistics and regenerates docs/BENCHMARK.md. Package again after a benchmark to embed the new numbers. Preview refreshes the cover, checks controls and export, and captures a narrow layout under `work/`. Dev serves the packaged viewer at http://127.0.0.1:5173.
- `.deps/`, `node_modules/`, `build/` and `dist/` can be regenerated with the commands above. No build step needs `work/`.

## Toolchain and scope

The compiler is an [unofficial binary build](https://github.com/oh-meh/rattle-unofficial-build/releases/tag/3237c14-1) of [Anthropic Rattle at 3237c1496](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56). The browser target comes from [rattle-wasm v0.1.0](https://github.com/mikamika06/rattle-wasm/releases/tag/v0.1.0). Both are research tools. This project uses Rattle's Rust dialect and raw pointers at the Wasm boundary. The build performs no formal proof checking. Treat this as a local prototype for trusted inputs.

The frozen comparison fixture at tests/fixtures/mvp-0.1.0.mjs is the original unmodified release module with its embedded Wasm. Its SHA-256 is `f19323de1ac7916e71cb0784f2aaa758f91e487875be6ca75b582f8ead68788e`. It is only imported by the benchmark. The release includes the notices for both versions.

See [benchmark notes](docs/BENCHMARK.md) for recording details. The archive includes [third-party notices](THIRD-PARTY-NOTICES.txt.gz) for the [Three.js](https://github.com/mrdoob/three.js) reference, toolchain libraries and fonts. The viewer also offers those notices in its Method dialog.
