// Reads the newest published installer from GitHub Releases. Nothing about it is written by hand.
const cfg = JSON.parse(document.getElementById('site-config').textContent)
const KEY = `releases:${cfg.owner}/${cfg.repo}`, FRESH = 10 * 60e3
const $ = s => document.querySelector(s)
const size = n => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`

/** The installer and, when it is split, the data files that must sit next to it. */
export function pickInstaller(releases) {
  for (const r of releases) {
    if (r.draft || r.prerelease) continue
    const ready = r.assets.filter(a => a.state === 'uploaded')
    const exe = ready.filter(a => /\.(exe|msi)$/i.test(a.name)).sort((a, b) => /setup|install/i.test(b.name) - /setup|install/i.test(a.name))[0]
    if (!exe) continue
    const stem = exe.name.replace(/\.\w+$/, '')
    const parts = ready.filter(a => a.name.startsWith(stem + '-') && /\.bin$/i.test(a.name)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
    return { version: r.tag_name.replace(/^v(?=\d)/i, ''), date: r.published_at, notes: r.html_url, files: [exe, ...parts] }
  }
  return null
}

async function fetchReleases() {
  try { const c = JSON.parse(sessionStorage.getItem(KEY)); if (c && Date.now() - c.at < FRESH) return c.data } catch { /* no usable copy */ }
  const r = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/releases?per_page=20`, { headers: { Accept: 'application/vnd.github+json' } })
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`)
  const data = (await r.json()).map(({ draft, prerelease, tag_name, published_at, html_url, assets }) =>
    ({ draft, prerelease, tag_name, published_at, html_url, assets: assets.map(({ name, size, state, browser_download_url }) => ({ name, size, state, browser_download_url })) }))
  try { sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), data })) } catch { /* private mode */ }
  return data
}

function show(state, title, text) {
  $('#release').dataset.state = state
  $('#releaseTitle').textContent = title; $('#releaseText').textContent = text
}

function save(url) {
  const a = document.createElement('a'); a.href = url; a.download = ''; a.rel = 'noopener'
  document.body.append(a); a.click(); a.remove()
}

export async function initRelease() {
  const main = $('#getButton'), label = main.querySelector('span')
  try {
    const found = pickInstaller(await fetchReleases())
    if (!found) {
      show('none', 'Download not available yet', 'The first version has not been published. This page picks it up from GitHub as soon as it is.')
      label.textContent = 'See releases on GitHub'; main.href = cfg.releases
      return
    }
    const total = found.files.reduce((s, f) => s + f.size, 0), many = found.files.length > 1
    $('#relVersion').textContent = found.version
    $('#relDate').textContent = new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(found.date))
    $('#relSize').textContent = size(total)
    show('ready', `Version ${found.version}`, many
      ? `The download is ${found.files.length} files. Keep them in the same folder, then open the .exe.`
      : 'Open the installer when the download finishes.')
    main.href = found.files[0].browser_download_url
    $('#relNotes').href = found.notes
    if (many) {
      $('#relFiles').replaceChildren(...found.files.map(f => {
        const li = document.createElement('li'), a = document.createElement('a'), s = document.createElement('span')
        a.href = f.browser_download_url; a.textContent = f.name; s.textContent = size(f.size); li.append(a, s); return li
      }))
      $('#relFiles').hidden = false
      main.addEventListener('click', e => {
        e.preventDefault()
        // one click, every part: browsers start them one after another
        found.files.forEach((f, i) => setTimeout(() => save(f.browser_download_url), i * 1200))
        label.textContent = 'Downloading'; setTimeout(() => { label.textContent = 'Download for Windows' }, 6000)
      })
    }
  } catch (e) {
    console.warn('Release check failed:', e.message)
    show('error', 'Could not check the latest version', 'GitHub did not answer. The files are on the releases page.')
    label.textContent = 'Open releases on GitHub'; main.href = cfg.releases
  }
}
