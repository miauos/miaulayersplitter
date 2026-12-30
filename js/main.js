import { Stage, loadDemo, paint, calm } from './stage.js?v=febd77ccac'
import { initRelease } from './release.js?v=febd77ccac'

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)]
const pretty = l => l.n.replaceAll('_', ' ')
const folder = l => l.f.split('/').at(-2).replaceAll('_', ' ')
const near = (el, fn, margin = '500px') => { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); fn() } }, { rootMargin: margin }); o.observe(el) }

/* ---------- glass that bends what is behind it (Chromium; others keep the blur) ---------- */
let lensId = 0
function lens(el) {
  const id = 'lens' + ++lensId, NS = 'http://www.w3.org/2000/svg', f = document.createElementNS(NS, 'filter')
  f.id = id; f.setAttribute('color-interpolation-filters', 'sRGB')
  for (const [k, v] of Object.entries({ x: 0, y: 0, width: 1, height: 1 })) f.setAttribute(k, v)
  const im = document.createElementNS(NS, 'feImage'), dm = document.createElementNS(NS, 'feDisplacementMap')
  im.setAttribute('result', 'map'); im.setAttribute('preserveAspectRatio', 'none')
  for (const [k, v] of Object.entries({ in: 'SourceGraphic', in2: 'map', xChannelSelector: 'R', yChannelSelector: 'G', scale: 46 })) dm.setAttribute(k, v)
  f.append(im, dm); $('#lenses').append(f)
  const draw = () => {
    const w = el.offsetWidth, h = el.offsetHeight
    if (!w || !h) return
    const r = Math.min(parseFloat(getComputedStyle(el).borderRadius) || 0, w / 2, h / 2), edge = Math.min(24, h / 2)
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const x = c.getContext('2d'), d = x.createImageData(w, h)
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) {
      const qx = Math.abs(i + .5 - w / 2) - (w / 2 - r), qy = Math.abs(j + .5 - h / 2) - (h / 2 - r)
      const ax = Math.max(qx, 0), ay = Math.max(qy, 0), len = Math.hypot(ax, ay)
      const depth = r - len - Math.min(Math.max(qx, qy), 0)
      let nx = 0, ny = 0
      if (len > 0) { nx = ax / len; ny = ay / len } else if (qx > qy) nx = 1; else ny = 1
      const m = Math.max(0, 1 - Math.max(0, depth) / edge) ** 3
      d.data[k] = 128 - nx * Math.sign(i + .5 - w / 2) * m * 127; d.data[k + 1] = 128 - ny * Math.sign(j + .5 - h / 2) * m * 127; d.data[k + 2] = 128; d.data[k + 3] = 255
    }
    x.putImageData(d, 0, 0)
    im.setAttribute('href', c.toDataURL()); im.setAttribute('width', w); im.setAttribute('height', h)
    el.style.setProperty('--lens', `url(#${id})`)
  }
  let q; new ResizeObserver(() => { clearTimeout(q); q = setTimeout(draw, 120) }).observe(el)
}
if (window.chrome && matchMedia('(min-width:901px)').matches) $$('[data-lens]').forEach(lens)

/* ---------- navigation ---------- */
const nav = $('.nav'), menu = $('#menu'), burger = $('.burger'), marker = $('.marker')
const links = $$('a', menu)
function openMenu(on) { nav.classList.toggle('open', on); burger.setAttribute('aria-expanded', on) }
burger.onclick = () => openMenu(!nav.classList.contains('open'))
menu.addEventListener('click', e => { if (e.target.closest('a')) openMenu(false) })
document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { openMenu(false); burger.focus() } })
document.addEventListener('pointerdown', e => { if (!nav.contains(e.target)) openMenu(false) })
let here = null
function mark(a) {
  marker.style.opacity = a ? 1 : 0
  if (a) { marker.style.width = a.offsetWidth + 'px'; marker.style.transform = `translateX(${a.offsetLeft}px)` }
}
links.forEach(a => { a.onpointerenter = () => mark(a) }); menu.onpointerleave = () => mark(here)
let lastY = scrollY, queued = false
function onScroll() {
  queued = false
  const y = scrollY, line = innerHeight * .4
  nav.classList.toggle('tight', y > 60)
  if (Math.abs(y - lastY) > 6) { nav.classList.toggle('away', y > lastY && y > 700 && !nav.classList.contains('open')); lastY = y }
  let now = null
  for (const a of links) { const r = $(a.hash).getBoundingClientRect(); if (r.top < line && r.bottom > line) now = a }
  if (now !== here) { here?.classList.remove('here'); here?.removeAttribute('aria-current'); here = now; here?.classList.add('here'); here?.setAttribute('aria-current', 'true'); mark(here) }
}
addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(onScroll) } }, { passive: true })
document.fonts?.ready.then(() => mark(here)); onScroll()

/* ---------- entrances and light that follows the pointer ---------- */
const seen = new IntersectionObserver(es => {
  es.filter(e => e.isIntersecting).forEach((e, i) => { e.target.style.setProperty('--n', i); e.target.classList.add('in'); seen.unobserve(e.target) })
}, { threshold: .08, rootMargin: '0px 0px -6% 0px' })
$$('.reveal').forEach(el => seen.observe(el))
for (const el of $$('.btn,.card')) el.addEventListener('pointermove', e => {
  const r = el.getBoundingClientRect(); el.style.setProperty('--x', e.clientX - r.left + 'px'); el.style.setProperty('--y', e.clientY - r.top + 'px')
})

/* ---------- segmented controls: arrows move, the pill slides ---------- */
function segment(el, change) {
  const pill = $('i', el), all = $$('button', el)
  const move = () => { const b = all.find(b => b.getAttribute('aria-checked') === 'true'); pill.style.width = b.offsetWidth + 'px'; pill.style.transform = `translateX(${b.offsetLeft}px)`; all.forEach(x => { x.tabIndex = x === b ? 0 : -1 }) }
  const pick = b => { all.forEach(x => x.setAttribute('aria-checked', x === b)); move(); change(b.dataset.v ?? all.indexOf(b)) }
  all.forEach((b, i) => {
    b.onclick = () => pick(b)
    b.onkeydown = e => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); const n = all[(i + d + all.length) % all.length]; n.focus(); pick(n) } }
  })
  new ResizeObserver(move).observe(el); move()
  return v => pick(all.find(b => b.dataset.v === v))
}

/* ---------- pointing at layers ---------- */
function pointing(stage, area, tag) {
  const say = l => {
    tag.hidden = !l
    if (l) { const s = document.createElement('small'); s.textContent = folder(l); tag.replaceChildren(pretty(l), s) }
  }
  stage.onHover = say
  area.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return
    const r = stage.c.getBoundingClientRect(), p = tag.offsetParent?.getBoundingClientRect() ?? tag.parentElement.getBoundingClientRect()
    const x = Math.min(e.clientX - p.left + 18, p.width - 230), y = e.clientY - p.top + 22
    tag.style.transform = `translate(${x}px,${y}px)`
    stage.point((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2)
  })
  area.addEventListener('pointerleave', () => stage.point(null))
}

/* ---------- hero ---------- */
function hero(data) {
  const art = $('.hero-art'), stage = new Stage($('#heroStage'), data, { mode: 'fan', fit: .8 })
  const pause = $('#heroPause')
  let t = 0, px = 0, py = 0, still = calm.matches
  Object.assign(stage.to, { yaw: -.5, pitch: .07, spread: still ? .85 : 0 })
  if (still) Object.assign(stage, { yaw: -.5, pitch: .07, spread: .85 })
  stage.speed = 2.6
  stage.tick = dt => {
    if (still) return false
    t += dt
    const c = t % 13                                             // whole, apart, whole again
    stage.to.spread = c < 1.3 ? 0 : c < 10.2 ? 1 : 0
    stage.to.yaw = (stage.to.spread ? -.62 : -.16) + Math.sin(t * .42) * .10 + px * .22
    stage.to.pitch = .06 + Math.sin(t * .31) * .03 - py * .10
  }
  const area = $('.hero')
  area.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') { px = e.clientX / innerWidth * 2 - 1; py = e.clientY / innerHeight * 2 - 1 } })
  pointing(stage, area, $('#heroTag'))
  const label = () => { pause.toggleAttribute('data-off', still); pause.setAttribute('aria-label', still ? 'Play animation' : 'Pause animation') }
  pause.hidden = false; label()
  pause.onclick = () => { still = !still; motes.still = still; label(); stage.wake(); motes.wake() }
  const show = () => { if (stage.quads) art.classList.add('live'); else requestAnimationFrame(show) }
  stage.wake(); requestAnimationFrame(show)
  return stage
}

/* a few drifting points of light, only while the hero is on screen */
const motes = (() => {
  const c = $('.motes'), g = c.getContext('2d'), dots = Array.from({ length: 34 }, () => ({ x: Math.random(), y: Math.random(), z: .3 + Math.random() * .7, p: Math.random() * 6.3 }))
  const m = { still: calm.matches, on: false, raf: 0 }
  const frame = now => {
    m.raf = 0
    const d = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d)
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
    g.clearRect(0, 0, w, h)
    for (const o of dots) {
      const s = now / 1000, x = (o.x + Math.sin(s * .11 + o.p) * .02) * w, y = ((o.y - s * .006 * o.z) % 1 + 1) % 1 * h
      g.globalAlpha = (.25 + .3 * Math.sin(s * .7 + o.p)) * o.z; g.fillStyle = '#d5ceff'
      g.beginPath(); g.arc(x, y, o.z * 1.7 * d, 0, 6.3); g.fill()
    }
    m.wake()
  }
  m.wake = () => { if (!m.raf && m.on && !m.still && !document.hidden) m.raf = requestAnimationFrame(frame) }
  new IntersectionObserver(([e]) => { m.on = e.isIntersecting; m.wake() }).observe(c)
  document.addEventListener('visibilitychange', m.wake)
  return m
})()

/* ---------- see the magic ---------- */
function magic(data) {
  const view = $('#view'), c = $('#magicStage'), range = $('#spread')
  const stage = new Stage(c, data, { mode: 'burst', fit: .82 })
  let wanted = range.value / 100, first = true
  Object.assign(stage.to, { yaw: -.2, pitch: .05 }); stage.speed = 4.5
  near(c, () => setTimeout(() => { first = false; if (!view.classList.contains('flat')) { stage.to.spread = wanted; stage.wake() } }, 350), '-22% 0px')
  const slide = () => { wanted = range.value / 100; range.style.setProperty('--v', range.value + '%'); if (!first) stage.to.spread = wanted; stage.wake() }
  const setMode = segment($('#mode'), v => {
    const flat = v === 'original'
    view.classList.toggle('flat', flat); $('.slide').classList.toggle('off', flat)
    if (flat) stage.point(null)
    Object.assign(stage.to, { spread: flat ? 0 : wanted, yaw: flat ? 0 : -.2, pitch: flat ? 0 : .05 }); stage.wake()
  })
  range.oninput = () => { if (view.classList.contains('flat')) setMode('layers'); first = false; slide(); if (stage.group) stage.focus(stage.group) }
  slide()
  $('#parts').onclick = e => {
    const b = e.target.closest('button'); if (!b) return
    $$('#parts button').forEach(x => x.setAttribute('aria-pressed', x === b))
    b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm.matches ? 'auto' : 'smooth' })
    if (view.classList.contains('flat')) setMode('layers')
    stage.focus(b.dataset.g || null)
  }
  pointing(stage, c, $('#magicTag'))
  let from = null
  c.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY, stage.to.yaw, stage.to.pitch]; c.setPointerCapture(e.pointerId) })
  c.addEventListener('pointermove', e => {
    if (!from) return
    stage.to.yaw = Math.max(-1.15, Math.min(1.15, from[2] + (e.clientX - from[0]) * .0055))
    if (e.pointerType !== 'touch') stage.to.pitch = Math.max(-.6, Math.min(.6, from[3] + (e.clientY - from[1]) * .004))
    stage.wake()
  })
  for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, () => { from = null })
}

/* ---------- feature cards ---------- */
for (const el of $$('[data-wipe]')) {
  let to = 50, x = 50, held = false, raf = 0, on = false
  const step = now => {
    raf = 0
    if (!held) to = 50 + Math.sin(now / 1900) * 34
    x += (to - x) * .09; el.style.setProperty('--w', x + '%')
    wake()
  }
  const wake = () => { if (on && !raf && (!calm.matches || held)) raf = requestAnimationFrame(step) }
  new IntersectionObserver(([e]) => { on = e.isIntersecting; wake() }).observe(el)
  el.onpointermove = e => { const r = el.getBoundingClientRect(); held = true; to = (e.clientX - r.left) / r.width * 100; wake() }
  el.onpointerleave = () => { held = false }
}
{ const el = $('[data-recon]'); segment($('.seg', el), v => el.classList.toggle('cut', v === 'cut')) }
{ const pics = $$('.frame img'); segment($('#shots .seg'), i => pics.forEach((p, k) => p.classList.toggle('on', k === i))) }

const area = l => l.b[2] * l.b[3]
const repaint = (canvases) => { const all = () => canvases.forEach(([c, l, d, p]) => paint(c, d, l, p)); all(); new ResizeObserver(all).observe(canvases[0][0]) }

function strands(data) {
  const box = $('[data-strands]')
  const long = data.layers.filter(l => l.g === 'hair' && l.b[3] > l.b[2] * 1.5).sort((a, b) => area(b) - area(a)).slice(0, 9).sort((a, b) => a.b[0] - b.b[0])
  repaint(long.map(l => { const c = document.createElement('canvas'); box.append(c); return [c, l, data, .04] }))
}
function solo(data) {
  const box = $('[data-solo]'), c = $('canvas', box), s = $('span', box)
  const list = ['hair', 'clothing', 'face', 'accessories', 'body', 'clothing'].map((g, i) => data.layers.filter(l => l.g === g).sort((a, b) => area(b) - area(a))[i % 3]).filter(Boolean)
  let i = 0, on = false
  const show = () => { const l = list[i % list.length]; paint(c, data, l, .03); s.textContent = `${data.width} × ${data.height}` }
  show(); new ResizeObserver(show).observe(c)
  new IntersectionObserver(([e]) => { on = e.isIntersecting }).observe(box)
  if (!calm.matches) setInterval(() => {
    if (!on || document.hidden) return
    c.animate([{ opacity: 1 }, { opacity: 0, scale: .94 }], { duration: 260, easing: 'ease-in' }).onfinish = () => { i++; show(); c.animate([{ opacity: 0, scale: .94 }, { opacity: 1, scale: 1 }], { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' }) }
  }, 2800)
}
function fan(data) {
  const box = $('[data-fan]')
  const pick = ['hair', 'clothing', 'body', 'face', 'accessories', 'hair', 'clothing'].map((g, i) => data.layers.filter(l => l.g === g).sort((a, b) => area(b) - area(a))[Math.floor(i / 5) * 2 + 1]).filter(Boolean)
  repaint(pick.map((l, i) => {
    const c = document.createElement('canvas'), a = (i / (pick.length - 1) - .5) * 2
    c.style.cssText = `--i:${i};--dx:${a * 112}px;--dy:${-62 + a * a * 62 - (i % 2) * 34}px;--rot:${a * 16}deg`
    box.append(c); return [c, l, data, .1]
  }))
}

/* ---------- every layer on one sheet ---------- */
const gridOf = w => { const cols = Math.max(9, Math.round(w / 62)), size = w / cols; return { cols, size, h: Math.ceil($('#sheet').dataset.count / cols) * size } }
new ResizeObserver(([e]) => { $('#sheet').style.height = gridOf(e.contentRect.width).h + 'px' }).observe($('.sheet'))   // room is kept before the pictures load
function sheet(data) {
  const hint = matchMedia('(hover:none)').matches ? 'Tap a layer' : 'Point at a layer'
  $('#sheetName').textContent = hint
  const c = $('#sheet'), name = $('#sheetName'), g = c.getContext('2d')
  let cells = [], hot = -1, size = 0, cols = 0
  const order = ['hair', 'face', 'clothing', 'body', 'accessories'].flatMap(k => data.layers.filter(l => l.g === k))
  const draw = () => {
    const w = c.clientWidth, d = Math.min(devicePixelRatio || 1, 2)
    if (!w) return
    const m = gridOf(w), h = m.h; cols = m.cols; size = m.size
    c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); g.imageSmoothingQuality = 'high'
    cells = order.map((l, i) => {
      const x = (i % cols) * size, y = Math.floor(i / cols) * size, big = i === hot, pad = big ? 2 : size * .13
      if (big) { g.fillStyle = 'rgba(150,140,255,.24)'; g.beginPath(); g.roundRect(x + 1, y + 1, size - 2, size - 2, 14); g.fill() }
      const s = Math.min((size - pad * 2) / l.a[2], (size - pad * 2) / l.a[3], 2.2)
      g.globalAlpha = hot < 0 || big ? 1 : .55
      g.drawImage(data.img, ...l.a, x + (size - l.a[2] * s) / 2, y + (size - l.a[3] * s) / 2, l.a[2] * s, l.a[3] * s)
      g.globalAlpha = 1
      return l
    })
  }
  const at = e => { const r = c.getBoundingClientRect(), i = Math.floor((e.clientY - r.top) / size) * cols + Math.floor((e.clientX - r.left) / size); set(cells[i] ? i : -1) }
  const set = i => { if (i !== hot) { hot = i; name.textContent = i < 0 ? hint : cells[i].f; draw() } }
  c.onpointermove = at; c.onpointerdown = at; c.onpointerleave = e => { if (e.pointerType !== 'touch') set(-1) }
  let last = 0; new ResizeObserver(() => { if (c.clientWidth !== last) { last = c.clientWidth; draw() } }).observe(c)
}

function offer(data) {
  const stage = new Stage($('#offerStage'), data, { mode: 'fan', fit: .82 })
  let t = 0
  Object.assign(stage.to, { yaw: -.5, spread: .5 })
  if (calm.matches) Object.assign(stage, { yaw: -.5, spread: .5 })
  else stage.tick = dt => { t += dt; stage.to.yaw = -.5 + Math.sin(t * .5) * .16; stage.to.spread = .5 + Math.sin(t * .7) * .2 }
  stage.wake()
}

/* ---------- start ---------- */
near($('#download'), initRelease, '1200px')
const no3d = () => { $('#magicSorry').hidden = false; $('#view').classList.add('flat') }
loadDemo().then(data => {
  const safe = (fn, fail) => { try { fn(data) } catch (e) { console.warn(e.message); fail?.() } }
  safe(hero)
  near($('#magic'), () => safe(magic, no3d))
  near($('.c-detail'), () => { safe(strands); safe(solo) })
  near($('.p-out'), () => safe(fan))
  near($('#sheet'), () => safe(sheet))
  near($('.offer'), () => safe(offer))
}).catch(e => { console.warn(e.message); no3d() })
