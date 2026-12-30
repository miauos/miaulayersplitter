// Draws every exported layer as its own plane in 3D space. One texture, one draw call.
const VS = `#version 300 es
in vec3 p; in vec2 t; in vec2 k; out vec2 uv; out vec2 q;
void main(){ uv = t; q = k; gl_Position = vec4(p.xy * p.z, 0., p.z); }`
const FS = `#version 300 es
precision mediump float; uniform sampler2D s; in vec2 uv; in vec2 q; out vec4 o;
void main(){ vec4 c = texture(s, uv); c.rgb += vec3(.36,.30,.55) * q.y * c.a; o = c * q.x; }`

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const smooth = t => t * t * t * (t * (6 * t - 15) + 10)
export const calm = matchMedia('(prefers-reduced-motion: reduce)')

let shared
/** The demo data and its picture, loaded once for the whole page. */
export function loadDemo() {
  return shared ||= (async () => {
    const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r }
    const [data, blob] = await Promise.all([get('demo/layers.json').then(r => r.json()), get('demo/layers.webp').then(r => r.blob())])
    const img = await createImageBitmap(blob)
    // a small copy to answer "is this pixel part of the layer?" when pointing
    const q = 4, c = document.createElement('canvas')
    c.width = Math.ceil(img.width / q); c.height = Math.ceil(img.height / q)
    const x = c.getContext('2d', { willReadFrequently: true })
    x.drawImage(img, 0, 0, c.width, c.height)
    const px = x.getImageData(0, 0, c.width, c.height).data
    data.solid = (u, v) => px[(Math.floor(v / q) * c.width + Math.floor(u / q)) * 4 + 3] > 90
    data.img = img
    return data
  })()
}

export class Stage {
  /** mode "fan": parts slide apart as sheets, like the logo. mode "burst": every layer leaves its neighbours. */
  constructor(canvas, data, { mode = 'fan', fit = .86, onHover } = {}) {
    this.c = canvas; this.d = data; this.layers = data.layers.map(l => ({ ...l })); this.mode = mode; this.fit = fit; this.onHover = onHover
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance' })
    if (!gl) throw new Error('WebGL 2 is not available')
    this.spread = 0; this.yaw = 0; this.pitch = 0; this.zoom = 1; this.tx = 0; this.ty = 0
    this.to = { spread: 0, yaw: 0, pitch: 0, zoom: 1, tx: 0, ty: 0 }
    this.speed = 5; this.group = null; this.hover = -1; this.mouse = null; this.visible = false; this.tick = null
    this.prepare(); this.setup()
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true })
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.setup(); this.wake() })
    new ResizeObserver(() => this.wake()).observe(canvas)
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.wake() }, { rootMargin: '80px' }).observe(canvas)
    document.addEventListener('visibilitychange', () => this.wake())
  }

  prepare() {
    const { width: W, height: H, atlas } = this.d, layers = this.layers, n = layers.length, parts = [], sum = {}
    layers.forEach((l, i) => {
      const [x, y, w, h] = l.b
      l.X = (x + w / 2 - W / 2) / H; l.Y = -(y + h / 2 - H / 2) / H; l.hw = w / 2 / H; l.hh = h / 2 / H
      l.uv = [l.a[0] / atlas[0], l.a[1] / atlas[1], (l.a[0] + l.a[2]) / atlas[0], (l.a[1] + l.a[3]) / atlas[1]]
      if (parts.at(-1) !== l.p) parts.push(l.p)
      l.part = parts.length - 1; l.rank = i / (n - 1) - .5; l.alpha = 1; l.glow = 0; l.lift = 0
      const s = sum[l.p] ||= [0, 0, 0], a = l.hw * l.hh; s[0] += l.X * a; s[1] += l.Y * a; s[2] += a
    })
    const front = layers.findLast(l => l.p === 'front hair')?.part
    const count = {}, seen = {}
    for (const l of layers) count[l.part] = (count[l.part] || 0) + 1
    for (const l of layers) {
      const c = sum[l.p], j = seen[l.part] = (seen[l.part] ?? -1) + 1, m = count[l.part]
      l.cx = c[0] / c[2]; l.cy = c[1] / c[2]
      l.pz = l.part / Math.max(1, parts.length - 1) - .5          // which sheet
      l.iz = m > 1 ? j / (m - 1) - .5 : 0                         // place inside the sheet
      if (this.mode === 'fan' && front !== undefined && (l.g === 'face' || l.p === 'front hair')) l.pz = front / Math.max(1, parts.length - 1) - .5 - (l.g === 'face' ? .07 : 0)   // the face travels with its fringe
      const r = Math.hypot(l.X - l.cx, l.Y - l.cy) || 1
      l.ux = (l.X - l.cx) / r; l.uy = (l.Y - l.cy) / r
      l.wait = ((j * .618) % 1) * .35 + (.5 - l.rank) * .3
      if (this.mode === 'fan' && (l.g === 'face' || l.p === 'front hair')) l.wait = .2
    }
  }

  setup() {
    const gl = this.gl, sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o }
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); gl.useProgram(p)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    for (const [name, size, off] of [['p', 3, 0], ['t', 2, 12], ['k', 2, 20]]) { const a = gl.getAttribLocation(p, name); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, 28, off) }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.d.img)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0)
    this.buf = new Float32Array(this.layers.length * 42)
  }

  /** Bring one group forward ("hair", "face" ...) or all with null. */
  focus(group) {
    this.group = group
    const a = this.c.clientWidth / Math.max(1, this.c.clientHeight)
    const main = group ? this.layers.filter(l => (l.g === group || l.p === group) && l.p !== 'details') : []
    if (main.length) {
      // frame the pieces where they will be once they have moved apart, which itself depends on the zoom
      const now = [this.zoom, this.spread]
      this.spread = this.to.spread; this.zoom = 1
      for (let i = 0; i < 6; i++) {
        let x0 = 9, x1 = -9, y0 = 9, y1 = -9
        for (const l of main) { const [x, y] = this.place(l); x0 = Math.min(x0, x - l.hw); x1 = Math.max(x1, x + l.hw); y0 = Math.min(y0, y - l.hh); y1 = Math.max(y1, y + l.hh) }
        this.zoom = clamp(Math.min(a * .84 / ((x1 - x0) * this.fit), .84 / ((y1 - y0) * this.fit)), .9, 4.2)
        this.to.tx = (x0 + x1) / 2; this.to.ty = (y0 + y1) / 2
      }
      this.to.zoom = this.zoom; [this.zoom, this.spread] = now
    } else Object.assign(this.to, { zoom: 1, tx: 0, ty: 0 })
    this.wake()
  }

  point(x, y) { this.mouse = x === null ? null : [x, y]; this.wake() }
  wake() { if (!this.raf && this.visible && !document.hidden && !this.lost) { this.last = performance.now(); this.raf = requestAnimationFrame(t => this.frame(t)) } }

  frame(now) {
    this.raf = 0
    if (!this.visible || document.hidden || this.lost) return
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now
    let busy = this.tick ? this.tick(dt, now) !== false : false
    const k = 1 - Math.exp(-dt * this.speed)
    for (const key in this.to) { const d = this.to[key] - this[key]; if (Math.abs(d) > 1e-4) { this[key] += d * k; busy = true } else this[key] = this.to[key] }
    if (this.draw(dt)) busy = true
    if (busy) this.raf = requestAnimationFrame(t => this.frame(t))
  }

  place(l) {
    const t = smooth(clamp((this.spread * 1.65 - l.wait) / 1)), f = l.lift
    let x = l.X, y = l.Y, z
    if (this.mode === 'fan') {
      x += t * ((l.X - l.cx) * .22 + l.pz * .16); y += t * ((l.Y - l.cy) * .16 + l.pz * .05)
      z = t * (l.pz * 1.15 + l.iz * .11)
    } else {
      // pieces drift away from the middle of their part, parts away from the middle of the figure
      const g = t / Math.max(1, this.zoom * .8)
      x += g * ((l.X - l.cx) * 1.15 + l.X * .75 + l.pz * .34 + l.ux * .02); y += g * ((l.Y - l.cy) * .55 + l.cy * .14 + l.uy * .02)
      z = g * (l.pz * .6 + l.iz * .22)
    }
    return [x, y, z + f * .10]
  }

  draw(dt) {
    const gl = this.gl, c = this.c, dpr = Math.min(devicePixelRatio || 1, 2)
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr)
    if (!w || !h) return false
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
    gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT)
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch)
    const D = 2.9, sc = 2 * this.fit * this.zoom, asp = h / w, k = 1 - Math.exp(-dt * 9), b = this.buf
    let o = 0, busy = false, hit = -1
    const quads = this.quads ||= []
    this.layers.forEach((l, i) => {
      const on = !this.group || l.g === this.group || l.p === this.group
      const ta = on ? 1 : .045, tg = i === this.hover ? 1 : 0
      l.alpha += (ta - l.alpha) * k; l.glow += (tg * .5 - l.glow) * k; l.lift += (tg - l.lift) * k
      if (Math.abs(ta - l.alpha) > .004 || Math.abs(tg * .5 - l.glow) > .004) busy = true
      const [px, py, pz] = this.place(l), q = quads[i] ||= new Float32Array(12)
      for (let j = 0; j < 4; j++) {
        const x = px + (j & 1 ? l.hw : -l.hw) - this.tx, y = py + (j & 2 ? -l.hh : l.hh) - this.ty
        const x1 = x * cy + pz * sy, z1 = pz * cy - x * sy, y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp
        const v = Math.max(.2, (D - z2) / D)
        q[j * 3] = x1 * sc * asp / v; q[j * 3 + 1] = y1 * sc / v; q[j * 3 + 2] = v
      }
      const [u0, v0, u1, v1] = l.uv
      for (const j of [0, 1, 2, 2, 1, 3]) { b[o++] = q[j * 3]; b[o++] = q[j * 3 + 1]; b[o++] = q[j * 3 + 2]; b[o++] = j & 1 ? u1 : u0; b[o++] = j & 2 ? v1 : v0; b[o++] = l.alpha; b[o++] = l.glow }
      if (this.mouse && on && this.over(l, q)) hit = i
    })
    if (hit !== this.hover) { this.hover = hit; busy = true; this.onHover?.(hit < 0 ? null : this.layers[hit]) }
    gl.bufferData(gl.ARRAY_BUFFER, b, gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, this.layers.length * 6)
    return busy
  }

  over(l, q) {
    const mx = this.mouse[0] - q[0], my = this.mouse[1] - q[1], ax = q[3] - q[0], ay = q[4] - q[1], bx = q[6] - q[0], by = q[7] - q[1]
    const det = ax * by - ay * bx; if (Math.abs(det) < 1e-9) return false
    const s = (mx * by - my * bx) / det, t = (ax * my - ay * mx) / det
    return s > 0 && s < 1 && t > 0 && t < 1 && this.d.solid(l.a[0] + s * l.a[2], l.a[1] + t * l.a[3])
  }
}

/** Paints one layer into a small canvas, scaled to fit. */
export function paint(canvas, data, layer, pad = .1) {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth * dpr, h = canvas.clientHeight * dpr
  if (!w || !h) return
  canvas.width = w; canvas.height = h
  const [x, y, aw, ah] = layer.a, s = Math.min(w * (1 - pad * 2) / aw, h * (1 - pad * 2) / ah), g = canvas.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(data.img, x, y, aw, ah, (w - aw * s) / 2, (h - ah * s) / 2, aw * s, ah * s)
}
