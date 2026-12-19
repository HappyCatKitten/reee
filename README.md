![Reee — Rattle, WebAssembly and WebGL 2](docs/reee.svg)

# Reee

Reee is a Three.js r187 distribution with Rattle acceleration for bulk geometry and an optional lightweight renderer for large groups of animated objects. It keeps the Three.js JavaScript implementation of the public API, renderers and add-ons. Seven geometry methods can dispatch work to Rattle compiled to WebAssembly.

[**Download v0.4.0**](https://github.com/HappyCatKitten/reee/releases/tag/v0.4.0) · [Benchmark report](docs/BENCHMARK.md) · [Fast renderer API](docs/FAST.md) · [Build from source](#build-and-test)

## Try it

Extract the release ZIP and open the HTML files inside `dist/`. They work offline in a WebGL 2 browser.

- **Studio.html** uses the full API. Change the metal finish, orbit the sculpture, click a ring, or switch the lighting. The [example](src/gallery.js) uses physical materials, shadows, an environment map, picking and post-processing.
- **Reee.html** compares seven configurations. Choose **Reee API** against **Three.js** for a comparison with identical application code. **Reee GPU** uses the specialized instanced renderer. **Scale test** runs up to 100,000 cubes. Both tests can export raw JSON.
- **Blades.html** runs 10,000 animated objects in a single draw with `reee/fast`. Time updates require no instance buffer uploads after setup.

## Install

Install the versioned npm archive directly from the GitHub release. TypeScript users can also install matching declarations.

```sh
npm install https://github.com/HappyCatKitten/reee/releases/download/v0.4.0/reee-0.4.0.tgz
npm install -D @types/three@0.187.0
```

With a bundler, change the package name in your imports, including any add-ons.

```js
import * as THREE from 'reee'
import { OrbitControls } from 'reee/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'reee/addons/loaders/GLTFLoader.js'

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 100)
camera.position.z = 5
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(800, 600)
document.body.appendChild(renderer.domElement)
const controls = new OrbitControls(camera, renderer.domElement)
const geometry = new THREE.TorusKnotGeometry(1, 0.3, 256, 64)
geometry.computeVertexNormals()
const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xff753d }))
scene.add(mesh, new THREE.HemisphereLight(0xfffaff, 0x62558a, 3))
renderer.setAnimationLoop(ms => {
  mesh.rotation.y = ms * 0.0004
  controls.update()
  renderer.render(scene, camera)
})
```

For browser modules without a bundler, serve the ZIP over HTTP. [Studio's import map](examples/gallery.html) shows the required paths. For a single-file WebGL build without add-ons, use `dist/reee-standalone.mjs`. The modular `dist/reee.mjs` needs its neighboring files. Keep the third-party notices with either build.

## Compatibility

| Import | Coverage |
|---|---|
| `reee` | All 443 r187 root exports, including geometry, math, lighting, textures, materials, animation, skinning, cameras, audio, picking and WebGL rendering |
| `reee/webgpu` | 637 exports, including WebGPURenderer and node materials |
| `reee/tsl` | 819 shader language exports |
| `reee/addons`, `reee/addons/*`, `reee/examples/jsm/*` | The packaged r187 add-ons, including controls, loaders, exporters and post-processing |
| `reee/src/*` | Source imports matching the r187 directory layout |
| `reee/kernels` | `geometryStats()` and `enableGeometry(boolean)` for diagnostics |
| `reee/fast` | The separate [v0.3-style renderer](docs/FAST.md), including InstanceField and BatchedRenderer |

Use a single module graph. Mixing stock Three.js with Reee in one app can split caches and cause `instanceof` checks to fail. The benchmark intentionally loads both. As with Three.js, models, external decoder paths, WebGPU device support and browser permissions depend on your application.

**Verification on Chrome 153, Linux, Intel graphics** — [r187's unit suites](docs/upstream.json) passed 1,982 core and 145 add-on tests with zero failures and one upstream TODO. Stock r187 failed one WebGL signed-remainder test on the same machine. Reee generates a signed remainder using unsigned magnitudes for that GLSL operation. The WebGPU and WebGL paths ran on the Intel adapter with explicit Chromium flags. These checks cover the pinned release and this environment. Other drivers, third-party plug-ins and individual assets can behave differently.

## What runs in Rattle?

The [geometry kernels](src/core/geometry.rt) process compatible packed float32 triples for `BufferAttribute.applyMatrix3`, `applyMatrix4`, `applyNormalMatrix`, `transformDirection`, `Box3.setFromBufferAttribute`, `BufferGeometry.computeVertexNormals` and `normalizeNormals`. The [dispatch code](src/accelerate.js) preserves the JavaScript path for small or unsupported inputs and environments that disallow Wasm. The full engine keeps upstream scene traversal, materials and rendering. The fast engine additionally uses Rattle for scene transforms, camera math and mesh construction, plus handwritten Wasm SIMD and GPU instance animation.

### Results on this machine

| Median elapsed time | Reee | Three.js | Time saved |
|---|---:|---:|---:|
| Recompute normals, 66,049 vertices | 3.755 ms | 7.340 ms | **48.8%** |
| Rotate the same geometry | 1.180 ms | 1.688 ms | **30.1%** |
| Normalize normals | 0.600 ms | 0.720 ms | **16.7%** |
| Compute bounds | 0.460 ms | 0.490 ms | **6.1%** |
| Full API, 1,536 meshes in the seven-way run | 2.995 ms | 3.085 ms | **2.9%** |
| Fast GPU, 1,536 meshes in two draws | 2.523 ms | 3.085 ms | **18.2%** |
| Fast GPU, 100,000 cubes vs a custom Three.js GPU shader | 3.922 ms | 4.973 ms | **21.1%** |
| Fast GPU, 100,000 cubes vs CPU-updated Three.js instancing | 3.922 ms | 13.283 ms | **70.5%** |

The 2.9% frame difference is small relative to variation between trials. The trefoil scene does little geometry processing after construction. The fast GPU version batches its 1,536 meshes into two draws. The 100,000-cube comparison uses one draw per engine. Percentages use unrounded elapsed times. Hardware, precision and runtime load affect results. See [method, P95 and slower cases](docs/BENCHMARK.md), [geometry samples](docs/api-benchmark.json), [trefoil samples](docs/results.json) and [scale samples](docs/scale.json).

## Build and test

The ZIP and npm archive include prebuilt files. A Git checkout needs a local build. To rebuild from source, use x86-64 Linux with AVX2, Node.js (tested on 26.7.0), npm, Bash, curl, tar, sha256sum and Bubblewrap with user namespaces enabled. Chrome needs WebGL 2 and Wasm SIMD for the full comparison. The upstream tests use Git and require a working WebGPU adapter as well as WebGL 2. The optional native test uses GCC and taskset.

```sh
npm ci
npx playwright install chromium
npm run build
npm test
npm run test:upstream
npm run bench:api
npm run bench
npm run scale
npm run native
npm run report
npm run package
npm run preview
npm run dev
```

- The build downloads the two pinned tool archives into `.deps/`, checks their SHA-256 digests and runs compilation inside Bubblewrap. [setup.sh](scripts/setup.sh) gives the release URLs and digests. The scripts pin the native compiler binary separately.
- [build.sh](scripts/build.sh) runs the Rattle compiler to MIR and the community WebAssembly backend, exports seven named kernels, removes the command entry point and optimizes with Binaryen. The script also builds the SIMD module from WebAssembly text and compiles the separate geometry kernels. [compat.js](scripts/compat.js) creates the r187 distribution from the pinned npm package.
- Tests package both modules and check API signatures, rendering, loaders, geometry and TypeScript. The upstream command fetches a pinned sparse checkout of the tests and fixtures into `work/` and runs both engines. The benchmark replaces [results.json](docs/results.json) after all trials succeed. The scale test updates [scale.json](docs/scale.json). The native test replaces docs/native.json. The report script checks the stored statistics and regenerates docs/BENCHMARK.md. Package again after a benchmark to embed the new numbers. Preview refreshes the cover, checks controls and export, and captures a narrow layout under `work/`. Dev serves the packaged viewer at http://127.0.0.1:5173.
- `.deps/`, `node_modules/`, `build/` and `dist/` can be regenerated with the commands above. The project rebuilds without any existing `work/` contents.

## Toolchain and provenance

The compiler is an [unofficial binary build](https://github.com/oh-meh/rattle-unofficial-build/releases/tag/3237c14-1) of [Anthropic Rattle at 3237c1496](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56). The browser target comes from [rattle-wasm v0.1.0](https://github.com/mikamika06/rattle-wasm/releases/tag/v0.1.0). Both are research tools. This project uses Rattle's Rust dialect and raw pointers at the Wasm boundary. The build performs no formal proof checking. Treat this as a local prototype for trusted inputs.

The frozen comparison fixture at tests/fixtures/mvp-0.1.0.mjs is the original unmodified release module with its embedded Wasm. Its SHA-256 is `f19323de1ac7916e71cb0784f2aaa758f91e487875be6ca75b582f8ead68788e`. It is only imported by the benchmark. The release includes the notices for both versions.

See [benchmark notes](docs/BENCHMARK.md) for recording details. The archive includes [third-party notices](THIRD-PARTY-NOTICES.txt.gz) for the [Three.js](https://github.com/mrdoob/three.js) reference, toolchain libraries and fonts. The viewer also offers those notices in its Method dialog.
