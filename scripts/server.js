import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
export async function serve(port = 0) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const name = url.pathname.slice(1) || 'index.html'
    if (name === 'test.html') {
      res.setHeader('content-type', 'text/html')
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
      res.end('<!doctype html><link rel="icon" href="data:,">')
      return
    }
    if (
      !/^(index\.html|examples\/(field|gallery)\.html|dist\/(?:[\w.-]+\/)*[\w.-]+\.(?:js|mjs|wasm)|src\/[\w-]+\.(js|css)|tests\/fixtures\/mvp-0\.1\.0\.mjs|build\/(engine|simd)\.wasm|node_modules\/three\/build\/three\.(module|core|tsl|webgpu)\.js|docs\/results\.json)$/.test(
        name
      )
    ) {
      res.writeHead(404).end()
      return
    }
    try {
      const data = await fs.readFile(
        path.join(root, name === 'index.html' ? 'dist/Reee.html' : name)
      )
      res.setHeader(
        'content-type',
        {
          '.html': 'text/html; charset=utf-8',
          '.css': 'text/css',
          '.js': 'text/javascript',
          '.mjs': 'text/javascript',
          '.wasm': 'application/wasm',
          '.json': 'application/json'
        }[path.extname(name)]
      )
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
      res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
      res.setHeader('Cache-Control', 'no-store')
      res.end(data)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((ok, fail) => server.once('error', fail).listen(port, '127.0.0.1', ok))
  return { url: 'http://127.0.0.1:' + server.address().port, close: () => server.close() }
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  console.log((await serve(Number(process.env.PORT || 5173))).url)
