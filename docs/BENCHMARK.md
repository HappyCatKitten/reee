# Reee 0.3 · Results on 2026-12-19

Reee GPU completed the 1,536-mesh frame **47.7% faster than the original MVP** and **30.2% faster than Three.js**. Reee GPU issued two draws. Three.js and the MVP issued 1,536. All three submitted 178,176 triangles. The baseline was rerun alongside the new builds.

Percentages measure the change in elapsed time, calculated as 100 × (baseline time − engine time) / baseline time. Positive savings are labelled faster. All percentages use unrounded samples. A 50% reduction in time doubles throughput.

## Full frames

| Meshes | Engine | Median ms | P95 ms | vs Three.js median | vs MVP median |
|---:|:---|---:|---:|---:|---:|
| 96 | Rattle scalar | 1.348 | 2.915 | 3.9% faster | 0.9% slower |
| 96 | Reee SIMD | 1.197 | 3.015 | 14.6% faster | 10.3% faster |
| 96 | Batched SIMD | 0.950 | 2.535 | 32.3% faster | 28.8% faster |
| 96 | Reee GPU | 0.785 | 2.285 | 44.0% faster | 41.2% faster |
| 96 | Three.js | 1.402 | 3.320 | Baseline | 5.1% slower |
| 96 | Rattle 0.1 | 1.335 | 2.935 | 4.8% faster | Baseline |
| 384 | Rattle scalar | 1.230 | 3.145 | 22.4% faster | 23.2% faster |
| 384 | Reee SIMD | 1.318 | 3.255 | 16.9% faster | 17.8% faster |
| 384 | Batched SIMD | 1.123 | 2.860 | 29.2% faster | 30.0% faster |
| 384 | Reee GPU | 0.955 | 2.585 | 39.7% faster | 40.4% faster |
| 384 | Three.js | 1.585 | 4.420 | Baseline | 1.1% faster |
| 384 | Rattle 0.1 | 1.603 | 3.300 | 1.1% slower | Baseline |
| 1536 | Rattle scalar | 2.750 | 5.230 | 10.9% faster | 33.2% faster |
| 1536 | Reee SIMD | 2.580 | 5.740 | 16.4% faster | 37.3% faster |
| 1536 | Batched SIMD | 2.453 | 5.450 | 20.6% faster | 40.4% faster |
| 1536 | Reee GPU | 2.155 | 5.135 | 30.2% faster | 47.7% faster |
| 1536 | Three.js | 3.087 | 5.945 | Baseline | 25.0% faster |
| 1536 | Rattle 0.1 | 4.117 | 6.510 | 33.4% slower | Baseline |

Batched SIMD uploads transforms and tints each frame. Reee GPU stores motion parameters on the device and evaluates transforms in the vertex shader. Both use two instanced draws. The other four modes use one draw per mesh. The frame comparison therefore includes differences in draw strategy.

## One draw per engine

| Cubes | Reee GPU ms | Three CPU ms | vs CPU | Three GPU ms | vs GPU | Reee P95 ms |
|---:|---:|---:|---:|---:|---:|---:|
| 1536 | 0.648 | 1.197 | 45.9% faster | 0.867 | 25.4% faster | 1.585 |
| 10000 | 1.070 | 2.693 | 60.3% faster | 1.313 | 18.5% faster | 2.375 |
| 50000 | 2.015 | 7.138 | 71.8% faster | 2.945 | 31.6% faster | 4.475 |
| 100000 | 4.127 | 14.945 | 72.4% faster | 5.312 | 22.3% faster | 8.485 |

The scale test uses a grid of spinning cubes with one indexed draw, twelve triangles per cube, a solid fragment shader and no culling. Three CPU uses Three.js InstancedMesh and writes only the four changing entries of each matrix into a dynamic array. Three GPU uses InstancedMesh with static matrices and a custom shader fed by two motion attributes per instance. Reee uses InstanceField with compact descriptors. All three draw with WebGL 2. A custom packed Three.js geometry could change the result.

Each size has three trials with 12 warm-up frames and six blocks of six measured frames per engine. Order rotates and then reverses. Frame times include one-pixel readback. The submit samples stop immediately after render returns. Both metrics exclude setup. The harness compares both GPU variants with the CPU reference at three times per trial. Across 72 comparisons, at most 1 pixel exceeded the two-level channel tolerance per image. See [samples and per-trial medians](scale.json).

## Where assembly helped

**Browser.** Reee SIMD uses hand-written WebAssembly for world propagation, model-view matrices and normal matrices. At 1,536 meshes it was **25.5% faster** on transform updates and **6.2% faster** on full frames versus the optimized scalar build. Trial variability can be larger than the difference. Improving one CPU operation cannot guarantee the same gain once GPU work and synchronization are included.

**Native Linux.** On the same 2562 nodes, native Rattle O3 took 28.75 µs and hand-written x86-64 AVX took 11.21 µs per world propagation pass. Assembly was **61.0% faster** (2.56× the throughput). The test excludes local composition, JS, rendering and readback. The browser does not run the native code.

Both native programs start from identical double-precision local matrices at 1.3 seconds and mark the root dirty for every pass. Four alternating runs on logical CPU 0 each discard five warm-up batches and measure 20 batches of 256 passes. The complete matrix and state outputs matched byte for byte. World matrices also matched Three.js within 1e-10. See [native samples](native.json).

## Detailed timings

| 96 meshes | Creation ms | Update ms | Update vs Three.js | Frame medians by trial, ms |
|:---|---:|---:|:---|:---|
| Rattle scalar | 0.503 | 0.026 | 14.5% slower | 1.387 / 1.375 / 1.217 |
| Reee SIMD | 0.380 | 0.016 | 30.9% faster | 1.495 / 1.055 / 0.815 |
| Batched SIMD | 0.492 | 0.020 | 11.8% faster | 1.122 / 0.833 / 0.728 |
| Reee GPU | 0.473 | 0.001 | 94.5% faster | 0.925 / 0.862 / 0.568 |
| Three.js | 0.870 | 0.023 | Baseline | 1.740 / 1.283 / 1.025 |
| Rattle 0.1 | 0.635 | 0.082 | 258.2% slower | 1.678 / 1.053 / 1.270 |

| 384 meshes | Creation ms | Update ms | Update vs Three.js | Frame medians by trial, ms |
|:---|---:|---:|:---|:---|
| Rattle scalar | 0.780 | 0.044 | 7.9% faster | 1.600 / 0.942 / 1.585 |
| Reee SIMD | 0.935 | 0.037 | 21.9% faster | 1.503 / 1.043 / 1.433 |
| Batched SIMD | 0.815 | 0.038 | 19.3% faster | 1.453 / 0.752 / 1.420 |
| Reee GPU | 0.660 | &lt;0.001 | 98.2% faster | 1.000 / 0.695 / 1.333 |
| Three.js | 1.778 | 0.048 | Baseline | 1.578 / 1.205 / 2.133 |
| Rattle 0.1 | 1.035 | 0.163 | 243.9% slower | 1.820 / 1.388 / 1.720 |

| 1536 meshes | Creation ms | Update ms | Update vs Three.js | Frame medians by trial, ms |
|:---|---:|---:|:---|:---|
| Rattle scalar | 2.455 | 0.162 | 22.1% faster | 2.887 / 2.730 / 2.642 |
| Reee SIMD | 2.865 | 0.120 | 42.0% faster | 2.750 / 2.783 / 2.283 |
| Batched SIMD | 3.265 | 0.122 | 41.4% faster | 2.893 / 2.055 / 2.327 |
| Reee GPU | 2.460 | &lt;0.001 | 99.8% faster | 2.393 / 2.040 / 1.655 |
| Three.js | 7.088 | 0.207 | Baseline | 3.495 / 2.932 / 2.930 |
| Rattle 0.1 | 3.652 | 0.670 | 223.0% slower | 3.925 / 4.063 / 4.320 |

## How to read the results

Measured on 13th Gen Intel(R) Core(TM) i7-13620H under Linux in headless Chrome 153.0.8010.12 with ANGLE (Intel, Mesa Intel(R) Graphics (RPL-P), OpenGL 4.6). The common scene code uses the same fixed animation times, camera, lighting expressions and geometry. WebGL 2 at 640 × 480 with antialiasing and frustum culling disabled. The measurements apply to the tested workloads and device.

Three trials per size, each in a fresh page. The size order rotates. Each trial warms up for 24 frames, then rotates all six engines over twelve blocks of ten frames so each position occurs twice. Medians and nearest-rank P95 pool samples across trials. Each engine has 360 measured frames per size. Differences smaller than run-to-run variation are inconclusive, particularly at low object counts.

Creation times cover 72 constructions per size, including initial animation but excluding module loading, GPU upload and shader compilation. Ordinary meshes bind their matrix views on first update. GPU mode also builds static anchor matrices at construction. Creation cost alone does not measure time to first frame. SIMD and scalar share creation code.

CPU update timings include animation plus scene and camera world updates. Reee GPU defers per-instance math to the vertex shader, so only full frames include this cost. Each sample averages 12 successive updates. Full frames include animation, transform updates, drawing and one-pixel synchronous readback. Display refresh is excluded. Do not add the two timings together.

144 of 180 full-frame comparisons with Three.js were byte-identical across four timestamps per variant, trial and size. The harness also checks non-empty output, draw and triangle counts and WebGL errors. For driver variability it allows up to 0.5% of pixels with any channel off by more than two levels. Only zero total error receives an exact-match badge.

See [raw timings and percentage comparisons](results.json) for all samples. The offline viewer reruns one trial at a time. Timer precision, browser, GPU and background load can change results.
