// Local preview under the same path GitHub Pages uses: node tools/serve.mjs [port]
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from './build.mjs'

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist'), port = Number(process.argv[2] || 4173)
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', webmanifest: 'application/manifest+json', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', ico: 'image/x-icon', woff2: 'font/woff2', txt: 'text/plain', xml: 'application/xml' }
let { base } = await build(), busy = null
http.createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body) }
  try {
    if (!url.startsWith(base)) { res.writeHead(302, { Location: base }); return res.end() }
    if (url === base) busy ||= build().finally(() => { busy = null })   // reload the page to see an edit
    await busy
    const file = path.join(dist, url.slice(base.length) || 'index.html')
    if (!file.startsWith(dist)) return send(403, 'text/plain', 'No')
    const body = await readFile(file).catch(() => null)
    if (body) send(200, TYPES[path.extname(file).slice(1)] || 'application/octet-stream', body)
    else send(404, TYPES.html, await readFile(path.join(dist, '404.html')))
  } catch (e) { send(500, 'text/plain', e.message) }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}${base}`))
