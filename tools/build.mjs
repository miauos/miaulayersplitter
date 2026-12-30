// Builds the site into dist/. No dependencies: node tools/build.mjs
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = path.join(root, 'site'), out = path.join(root, 'dist')

export async function build() {
  const cfg = JSON.parse(await readFile(path.join(root, 'site.config.json'), 'utf8'))
  for (const k of ['owner', 'repo']) if (!/^[\w.-]+$/.test(cfg[k] ?? '')) throw new Error(`site.config.json: "${k}" is missing or not valid`)
  const repoUrl = `https://github.com/${cfg.owner}/${cfg.repo}`
  const root1 = cfg.repo.toLowerCase() === `${cfg.owner.toLowerCase()}.github.io`
  const siteUrl = (cfg.siteUrl || `https://${cfg.owner.toLowerCase()}.github.io/${root1 ? '' : cfg.repo + '/'}`).replace(/\/*$/, '/')
  const releases = cfg.releasesUrl || `${repoUrl}/releases`

  const demo = JSON.parse(await readFile(path.join(src, 'demo/layers.json'), 'utf8'))
  const count = g => String(demo.layers.filter(l => l.g === g).length)
  const folders = {}
  for (const l of demo.layers) { const f = l.f.split('/').at(-2); folders[f] = (folders[f] || 0) + 1 }
  const tree = Object.entries(folders).sort((a, b) => b[1] - a[1]).map(([f, n]) => `<li>${f}<span>${n} PNG</span></li>`).join('') + '<li>layers_info.json<span>order and position</span></li>'

  const hash = createHash('sha256')
  for (const d of ['css', 'js']) for (const f of (await readdir(path.join(src, d))).sort()) hash.update(await readFile(path.join(src, d, f)))
  const HASH = hash.digest('hex').slice(0, 10)
  const vars = {
    SITE_URL: siteUrl, BASE_PATH: new URL(siteUrl).pathname, REPO_URL: repoUrl, RELEASES_URL: releases, HASH,
    CONFIG_JSON: JSON.stringify({ owner: cfg.owner, repo: cfg.repo, releases }).replaceAll('<', '\\u003c'),
    LAYERS: String(demo.layers.length), W: String(demo.width), H: String(demo.height), TREE: tree,
    N_HAIR: count('hair'), N_FACE: count('face'), N_CLOTHING: count('clothing'), N_BODY: count('body'), N_ACCESSORIES: count('accessories'),
    DISK: String(cfg.requirements.diskGB), MODELS: String(cfg.requirements.modelsGB),
  }
  const fill = (s, name) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in vars)) throw new Error(`${name}: unknown value ${k}`); return vars[k] })

  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  await cp(src, out, { recursive: true })
  for (const f of ['index.html', '404.html']) await writeFile(path.join(out, f), fill(await readFile(path.join(src, f), 'utf8'), f))
  for (const f of await readdir(path.join(out, 'js'))) {
    const p = path.join(out, 'js', f)
    await writeFile(p, (await readFile(p, 'utf8')).replace(/from '(\.\/\w+\.js)'/g, `from '$1?v=${HASH}'`))
  }
  await writeFile(path.join(out, 'site.webmanifest'), JSON.stringify({
    name: 'Miau Layer Splitter', short_name: 'Miau', start_url: './', display: 'browser', background_color: '#090b18', theme_color: '#090b18',
    icons: [192, 512].map(n => ({ src: `img/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })),
  }))
  await writeFile(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${siteUrl}sitemap.xml\n`)
  await writeFile(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${siteUrl}</loc></url></urlset>\n`)
  await writeFile(path.join(out, '.nojekyll'), '')

  // every local file the page mentions must exist
  const html = await readFile(path.join(out, 'index.html'), 'utf8')
  const missing = []
  for (const [, u] of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) await readFile(path.join(out, u.split('?')[0])).catch(() => missing.push(u))
  for (const [, id] of html.matchAll(/href="#([\w-]+)"/g)) if (!html.includes(`id="${id}"`)) missing.push('#' + id)
  if (missing.length) throw new Error('Missing: ' + [...new Set(missing)].join(', '))
  return { siteUrl, base: vars.BASE_PATH, layers: demo.layers.length }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(await build())
