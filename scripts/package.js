import { compatibility } from './compat.js'
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
const read = (f) => fs.readFileSync(f, 'utf8')
const text = [
  'Reee • Third-party notices',
  'node_modules/three/LICENSE',
  'node_modules/@fontsource-variable/inter/LICENSE',
  'node_modules/@fontsource/ibm-plex-mono/LICENSE',
  '.deps/wasm/LICENSE',
  '.deps/wasm/NOTICE'
]
const base = '.deps/wasm/notices/rattle'
for (const f of fs.readdirSync(base, { recursive: true }).sort())
  if (fs.statSync(base + '/' + f).isFile()) text.push(base + '/' + f)
fs.writeFileSync(
  'build/NOTICE.txt.gz',
  gzipSync(text.map((f, i) => (i ? f + '\n\n' + read(f) : f)).join('\n\n'))
)
const compile = async (file) =>
  (
    await build({
      entryPoints: [file],
      write: false,
      format: 'esm',
      minify: true,
      bundle: true,
      loader: { '.woff2': 'dataurl', '.wasm': 'binary', '.gz': 'binary' },
      target: 'es2022'
    })
  ).outputFiles[0].text
await compatibility()
const js = await compile('src/app.js'),
  css = await compile('src/style.css')
const html = read('index.html')
  .replace('/*STYLE*/', () => css)
  .replace('/*APP*/', () => js.replace(/<\/script/gi, '<\\/script'))
fs.mkdirSync('dist', { recursive: true })
fs.writeFileSync('dist/Reee.html', html)
await build({
  entryPoints: ['src/index.js'],
  format: 'esm',
  target: 'es2022',
  bundle: true,
  outfile: 'dist/reee-fast.mjs',
  loader: { '.wasm': 'binary' },
  banner: { js: '// Reee 0.4.0 • See THIRD-PARTY-NOTICES.txt.gz for notices.' }
})
fs.copyFileSync('build/NOTICE.txt.gz', 'dist/THIRD-PARTY-NOTICES.txt.gz')

// Keep the readable example and the offline copy on the same source.
const example = read('examples/field.html')
const bundled = await build({
  stdin: {
    contents: example.split('<script type="module">')[1].split('</script>')[0],
    resolveDir: process.cwd() + '/examples'
  },
  bundle: true,
  write: false,
  minify: true,
  format: 'esm',
  target: 'es2022'
})
fs.writeFileSync(
  'dist/Blades.html',
  example.replace(
    /<script type="module">[\s\S]*?<\/script>/,
    () =>
      '<script type="module">' +
      bundled.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
      '</script>'
  )
)

const gallery = read('examples/gallery.html')
const galleryJS = await compile('src/gallery.js')
fs.writeFileSync(
  'dist/Studio.html',
  gallery.replace(
    /<script type="importmap">[\s\S]*?<\/script>\s*<script type="module".*?<\/script>/,
    () => '<script type="module">' + galleryJS.replace(/<\/script/gi, '<\\/script') + '</script>'
  )
)
