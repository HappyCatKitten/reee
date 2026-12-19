import { createRattle } from './rattle.js'
export const names = {
  reee: 'Reee API',
  gpu: 'Reee GPU',
  simd: 'Reee SIMD',
  rattle: 'Rattle scalar',
  batch: 'Batched SIMD',
  three: 'Three.js',
  mvp: 'Rattle 0.1'
}

export async function variants(wasm, simd, three, mvp, reee) {
  const rattle = await createRattle(wasm)
  const fast = await createRattle(wasm, simd)
  // Use separate arenas so switching variants cannot evict other scene caches.
  const batch = await createRattle(wasm, simd)
  batch.WebGLRenderer = batch.BatchedRenderer
  const gpu = await createRattle(wasm, simd)
  gpu.gpuMode = true
  return { rattle, simd: fast, batch, gpu, three, mvp, reee }
}

export function comparison(value, baseline) {
  if (!(baseline > 0)) return 'No baseline'
  const delta = (1 - value / baseline) * 100
  if (Math.abs(delta) < 0.05) return 'Even'
  return Math.abs(delta).toFixed(1) + '% ' + (delta > 0 ? 'faster' : 'slower')
}

// Signed percentage of baseline wall time saved. Negative means slower.
export function timeSavings(samples) {
  const result = {}
  for (const key in samples) {
    const comparisons = (result[key] = {})
    for (const ref in samples) {
      if (ref === key) continue
      const metrics = (comparisons[ref] = {})
      for (const metric of ['create', 'update', 'frame']) {
        const percentages = (metrics[metric] = {})
        for (const stat of ['median', 'p95']) {
          const baseline = samples[ref][metric][stat]
          percentages[stat] = baseline > 0 ? 100 * (1 - samples[key][metric][stat] / baseline) : null
        }
      }
    }
  }
  return result
}
