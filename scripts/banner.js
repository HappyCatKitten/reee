// Vector artwork for the repository header, drawn from a trefoil's parametric curve.
import { writeFileSync } from 'node:fs'
const art = []
for (let i = 0; i < 320; i++) {
  const t = (i * Math.PI) / 160
  const p = (t) => [Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t)]
  const [x, y] = p(t),
    [u, v] = p(t + 0.001)
  const angle = (Math.atan2(v - y, u - x) * 180) / Math.PI
  const width = 10 + 24 * (0.55 + 0.45 * Math.cos(9 * t))
  const hue = (18 + (300 * i) / 320) % 360
  art.push({
    z: -Math.sin(3 * t),
    shape: `<path transform="translate(${(810 + x * 39).toFixed(1)} ${(132 - y * 39).toFixed(1)}) rotate(${(-angle).toFixed(1)})" d="M0 -${width.toFixed(1)}V${width.toFixed(1)}" stroke="hsl(${Math.round(hue)},90%,67%)"/>`
  })
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="300" viewBox="0 0 1040 300" role="img" aria-label="Reee. Rattle, WebAssembly and WebGL 2.">
<rect width="1040" height="300" rx="22" fill="#101117"/>
<g font-family="system-ui,sans-serif">
<text x="58" y="77" font-size="17" font-weight="600" letter-spacing="3" fill="#ff8956">3D ENGINE  /  0.4</text>
<text x="50" y="187" font-size="119" font-weight="700" letter-spacing="-7" fill="#fafaff">Reee</text>
<text x="58" y="242" font-size="25" fill="#c6c6d6">Rattle  ·  WebAssembly  ·  WebGL 2</text>
</g>
<g stroke-width="2.25" stroke-linecap="round">
${art
  .sort((a, b) => a.z - b.z)
  .map((x) => x.shape)
  .join('\n')}
</g></svg>\n`
writeFileSync('docs/reee.svg', svg)
