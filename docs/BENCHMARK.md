# Reee 0.4 · Results on 2026-12-19

Reee GPU completed the 1,536-mesh frame **37.7% faster than the original MVP** and **18.2% faster than Three.js**. Reee GPU issued two draws. Three.js and the MVP issued 1,536. All three submitted 178,176 triangles. The baseline was rerun alongside the new builds.

Percentages measure the change in elapsed time, calculated as 100 × (baseline time − engine time) / baseline time. Positive savings are labelled faster. All percentages use unrounded samples. A 50% reduction in time doubles throughput.

## Full API and geometry

| Workload | Reee median ms | Three.js median ms | Reee vs Three.js | Reee P95 ms | Three.js P95 ms |
|:---|---:|---:|---:|---:|---:|
| Rotate geometry | 1.180 | 1.688 | 30.1% faster | 1.225 | 1.780 |
| Compute bounds | 0.460 | 0.490 | 6.1% faster | 0.475 | 0.505 |
| Rebuild vertex normals | 3.755 | 7.340 | 48.8% faster | 3.910 | 8.220 |
| Normalize normals | 0.600 | 0.720 | 16.7% faster | 0.620 | 0.785 |
| Trefoil frame, two-engine run | 3.070 | 3.245 | 5.4% faster | 6.745 | 7.200 |

The full API uses r187 plus Rattle geometry kernels. This separate two-engine run uses identical API calls on a 256 × 256 segment sphere with 66,049 vertices. Each trial discards 16 calls per operation and engine, then alternates ten blocks of six measured calls. All position and normal elements and computed bounds matched after each trial. The frame row uses the same 1,536-mesh trefoil, 24 warm-up frames and 40 measured frames per trial and engine. This scene does little bulk geometry work while rendering. Its small timing differences fall within ordinary run variation. See [the two-engine samples](api-benchmark.json).

## Full frames

| Meshes | Engine | Median ms | P95 ms | vs Three.js median | vs MVP median |
|---:|:---|---:|---:|---:|---:|
| 96 | Rattle scalar | 1.315 | 2.815 | 16.5% faster | 3.3% faster |
| 96 | Reee SIMD | 1.325 | 2.935 | 15.9% faster | 2.6% faster |
| 96 | Batched SIMD | 1.095 | 2.805 | 30.5% faster | 19.5% faster |
| 96 | Reee GPU | 1.008 | 2.670 | 36.0% faster | 25.9% faster |
| 96 | Three.js | 1.575 | 2.930 | Baseline | 15.8% slower |
| 96 | Rattle 0.1 | 1.360 | 2.700 | 13.7% faster | Baseline |
| 96 | Reee API | 1.505 | 3.015 | 4.4% faster | 10.7% slower |
| 384 | Rattle scalar | 1.740 | 3.185 | 7.4% faster | 1.8% faster |
| 384 | Reee SIMD | 2.098 | 3.420 | 11.6% slower | 18.3% slower |
| 384 | Batched SIMD | 1.472 | 3.030 | 21.7% faster | 16.9% faster |
| 384 | Reee GPU | 1.315 | 3.070 | 30.1% faster | 25.8% faster |
| 384 | Three.js | 1.880 | 3.590 | Baseline | 6.1% slower |
| 384 | Rattle 0.1 | 1.773 | 3.510 | 5.7% faster | Baseline |
| 384 | Reee API | 1.700 | 3.450 | 9.6% faster | 4.1% faster |
| 1536 | Rattle scalar | 2.657 | 5.675 | 13.9% faster | 34.4% faster |
| 1536 | Reee SIMD | 2.750 | 5.855 | 10.9% faster | 32.1% faster |
| 1536 | Batched SIMD | 2.763 | 6.070 | 10.5% faster | 31.8% faster |
| 1536 | Reee GPU | 2.523 | 5.650 | 18.2% faster | 37.7% faster |
| 1536 | Three.js | 3.085 | 6.280 | Baseline | 23.8% faster |
| 1536 | Rattle 0.1 | 4.050 | 7.335 | 31.3% slower | Baseline |
| 1536 | Reee API | 2.995 | 6.250 | 2.9% faster | 26.0% faster |

Batched SIMD uploads transforms and tints each frame. Reee GPU stores motion parameters on the device and evaluates transforms in the vertex shader. Both use two instanced draws. The other five modes use one draw per mesh. The frame comparison therefore includes differences in draw strategy.

## One draw per engine

| Cubes | Reee GPU ms | Three CPU ms | vs CPU | Three GPU ms | vs GPU | Reee P95 ms |
|---:|---:|---:|---:|---:|---:|---:|
| 1536 | 0.893 | 1.297 | 31.2% faster | 1.042 | 14.4% faster | 2.035 |
| 10000 | 1.090 | 3.565 | 69.4% faster | 1.340 | 18.7% faster | 2.215 |
| 50000 | 2.817 | 10.690 | 73.6% faster | 3.883 | 27.4% faster | 5.970 |
| 100000 | 3.922 | 13.283 | 70.5% faster | 4.973 | 21.1% faster | 7.510 |

The scale test uses a grid of spinning cubes with one indexed draw, twelve triangles per cube, a solid fragment shader and no culling. Three CPU uses Three.js InstancedMesh and writes only the four changing entries of each matrix into a dynamic array. Three GPU uses InstancedMesh with static matrices and a custom shader fed by two motion attributes per instance. Reee uses InstanceField with compact descriptors. All three draw with WebGL 2. A custom packed Three.js geometry could change the result.

Each size has three trials with 12 warm-up frames and six blocks of six measured frames per engine. Order rotates and then reverses. Frame times include one-pixel readback. The submit samples stop immediately after render returns. Both metrics exclude setup. The harness compares both GPU variants with the CPU reference at three times per trial. Across 72 comparisons, at most 1 pixel exceeded the two-level channel tolerance per image. See [samples and per-trial medians](scale.json).

## Where assembly helped

**Browser.** Reee SIMD uses hand-written WebAssembly for world propagation, model-view matrices and normal matrices. At 1,536 meshes it was **25.0% faster** on transform updates and **3.5% slower** on full frames versus the optimized scalar build. Trial variability can be larger than the difference. Improving one CPU operation cannot guarantee the same gain once GPU work and synchronization are included.

**Native Linux.** On the same 2562 nodes, native Rattle O3 took 28.75 µs and hand-written x86-64 AVX took 11.21 µs per world propagation pass. Assembly was **61.0% faster** (2.56× the throughput). The test excludes local composition, JS, rendering and readback. The browser does not run the native code.

Both native programs start from identical double-precision local matrices at 1.3 seconds and mark the root dirty for every pass. Four alternating runs on logical CPU 0 each discard five warm-up batches and measure 20 batches of 256 passes. The complete matrix and state outputs matched byte for byte. World matrices also matched Three.js within 1e-10. See [native samples](native.json).

## Detailed timings

| 96 meshes | Creation ms | Update ms | Update vs Three.js | Frame medians by trial, ms |
|:---|---:|---:|:---|:---|
| Rattle scalar | 0.663 | 0.033 | 1.3% slower | 1.363 / 1.247 / 1.445 |
| Reee SIMD | 0.672 | 0.026 | 18.8% faster | 1.343 / 1.307 / 1.315 |
| Batched SIMD | 0.625 | 0.026 | 18.8% faster | 1.013 / 1.078 / 1.205 |
| Reee GPU | 0.703 | 0.002 | 94.8% faster | 1.160 / 0.957 / 1.008 |
| Three.js | 1.397 | 0.032 | Baseline | 1.537 / 1.698 / 1.543 |
| Rattle 0.1 | 0.755 | 0.088 | 175.3% slower | 1.375 / 1.110 / 1.450 |
| Reee API | 1.407 | 0.030 | 7.8% faster | 1.468 / 1.535 / 1.560 |

| 384 meshes | Creation ms | Update ms | Update vs Three.js | Frame medians by trial, ms |
|:---|---:|---:|:---|:---|
| Rattle scalar | 1.435 | 0.059 | 9.2% slower | 1.703 / 1.820 / 1.685 |
| Reee SIMD | 1.670 | 0.055 | 1.9% slower | 1.870 / 2.223 / 1.975 |
| Batched SIMD | 1.657 | 0.058 | 6.5% slower | 1.403 / 1.585 / 1.477 |
| Reee GPU | 1.258 | 0.001 | 97.7% faster | 1.290 / 1.383 / 1.318 |
| Three.js | 2.070 | 0.054 | Baseline | 2.005 / 1.858 / 1.775 |
| Rattle 0.1 | 1.247 | 0.164 | 201.9% slower | 1.802 / 1.795 / 1.730 |
| Reee API | 2.328 | 0.047 | 13.4% faster | 1.888 / 1.655 / 1.590 |

| 1536 meshes | Creation ms | Update ms | Update vs Three.js | Frame medians by trial, ms |
|:---|---:|---:|:---|:---|
| Rattle scalar | 2.340 | 0.160 | 23.8% faster | 2.475 / 2.780 / 2.762 |
| Reee SIMD | 3.325 | 0.120 | 42.9% faster | 2.605 / 2.648 / 3.068 |
| Batched SIMD | 4.693 | 0.118 | 43.8% faster | 2.620 / 2.900 / 2.827 |
| Reee GPU | 2.680 | &lt;0.001 | 99.6% faster | 2.268 / 2.517 / 2.700 |
| Three.js | 7.840 | 0.210 | Baseline | 3.107 / 3.068 / 3.128 |
| Rattle 0.1 | 2.938 | 0.655 | 212.1% slower | 4.030 / 4.083 / 4.040 |
| Reee API | 5.280 | 0.207 | 1.5% faster | 2.893 / 2.983 / 3.083 |

## How to read the results

Measured on 13th Gen Intel(R) Core(TM) i7-13620H under Linux in headless Chrome 153.0.8010.12 with ANGLE (Intel, Mesa Intel(R) Graphics (RPL-P), OpenGL 4.6). The common scene code uses the same fixed animation times, camera, lighting expressions and geometry. WebGL 2 at 640 × 480 with antialiasing and frustum culling disabled. The measurements apply to the tested workloads and device.

Three trials per size, each in a fresh page. The size order rotates. Each trial warms up for 24 frames, then rotates all seven engines over fourteen blocks of ten frames so each position occurs twice. Medians and nearest-rank P95 pool samples across trials. Each engine has 420 measured frames per size. Differences smaller than run-to-run variation are inconclusive, particularly at low object counts.

Creation times cover 84 constructions per size, including initial animation but excluding module loading, GPU upload and shader compilation. Ordinary meshes bind their matrix views on first update. GPU mode also builds static anchor matrices at construction. Creation cost alone does not measure time to first frame. SIMD and scalar share creation code.

CPU update timings include animation plus scene and camera world updates. Reee GPU defers per-instance math to the vertex shader, so only full frames include this cost. Each sample averages 12 successive updates. Full frames include animation, transform updates, drawing and one-pixel synchronous readback. Display refresh is excluded. Do not add the two timings together.

180 of 216 full-frame comparisons with Three.js were byte-identical across four timestamps per variant, trial and size. The harness also checks non-empty output, draw and triangle counts and WebGL errors. For driver variability it allows up to 0.5% of pixels with any channel off by more than two levels. Only zero total error receives an exact-match badge.

See [raw timings and percentage comparisons](results.json) for all samples. The offline viewer reruns one trial at a time. Timer precision, browser, GPU and background load can change results.
