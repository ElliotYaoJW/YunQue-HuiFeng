/**
 * 空楼闻钟 • 山城
 * 建筑图纸均按 [东、高、进深] 记点，写入顶点时将进深转为世界负 Z。
 * 同一分区、材质的构件合批，按所在区段切换细节层，保持转身时的景深。
 */
import * as T from 'three'
import skyUrl from './sky.jpg'
import northUrl from './north.jpg'
import rockUrl from './rock.jpg'
import basaltUrl from './basalt.jpg'
import carvingsUrl from './carvings.jpg'
import bronzeUrl from './bronze.jpg'
import stormUrl from './storm.jpg'
import easternUrl from './eastern.jpg'
import { Reflector } from 'three/addons/objects/Reflector.js'
import pavingUrl from './paving.jpg'

type P = [number, number, number]
type RGBA = [number, number, number, number]
type Painter = CanvasRenderingContext2D
type Shade = number | T.Color
const pi = Math.PI,
  tau = pi * 2
const { sin, cos, abs, max, min, floor, round, ceil, sqrt, hypot, pow } = Math
const clamp = T.MathUtils.clamp
const lerp = (a: number, b: number, t: number) => a + t * (b - a)
function seedStream(seed: number) {
  return function rand(a = 0, b = 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return a + (b - a) * (seed / 4294967296)
  }
}
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const norm = (a: P): P => {
  const s = 1 / (hypot(...a) || 1)
  return [a[0] * s, a[1] * s, a[2] * s]
}
const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const tide = (p: P, v: P, k: number): P => [p[0] + v[0] * k, p[1] + v[1] * k, p[2] + v[2] * k]
const mix = (p: P, b: P, k: number): P => [lerp(p[0], b[0], k), lerp(p[1], b[1], k), lerp(p[2], b[2], k)]
const VERTICAL: P = [0, 1, 0]
const palette = new Map<number, T.Color>()
function rgb(c: Shade) {
  if (typeof c !== 'number') return c
  let col = palette.get(c)
  if (!col) {
    col = new T.Color(c)
    palette.set(c, col)
  }
  return col
}
function tint(c: Shade, v: number) {
  return rgb(c).clone().multiplyScalar(v)
}
const STONE = 0xaca596,
  LIGHT_STONE = 0xd4ccc0,
  INK = 0x524338,
  RED = 0x813c2d
const BRONZE = 0xba8748,
  GOLD = 0xe2b462,
  JADE = 0x447673,
  ROOF = 0x566273

const enum Tile {
  Plain,
  Timber,
  Granite,
  Slates,
  Lattice,
  Planks,
  Course,
  Ruyi,
  Brocade,
  Moulding,
  Bark,
  Drum,
  StonePanel,
  Scales,
  Sand,
  Flame,
}

class Batch {
  private pos: number[] = []
  private uv: number[] = []
  private tint: number[] = []
  private idx: number[] = []
  private current: P = [0, 0, 0]
  private c = 1
  private s = 0
  // 本地朝向用于门廊、铺面等重复构件，允许嵌套。
  at(x: number, y: number, d: number, yaw: number, draw: () => void) {
    const o = this.current,
      c = this.c,
      s = this.s
    this.current = this.world([x, y, d])
    this.c = c * cos(yaw) - s * sin(yaw)
    this.s = s * cos(yaw) + c * sin(yaw)
    draw()
    this.current = o
    this.c = c
    this.s = s
  }
  world(p: P): P {
    return [
      this.current[0] + p[0] * this.c - p[2] * this.s,
      this.current[1] + p[1],
      this.current[2] + p[0] * this.s + p[2] * this.c,
    ]
  }
  face(
    a: P,
    b: P,
    c: P,
    d: P | null,
    color: Shade,
    tile = Tile.Plain,
    uv: RGBA = [0, 0, 1, 1],
    flat = false,
    gain?: RGBA
  ) {
    const i = this.pos.length / 3,
      k = rgb(color)
    let x0 = uv[0],
      y0 = uv[1],
      x1 = uv[2],
      y1 = uv[3]
    if (!flat) {
      const col = tile % 4,
        row = floor(tile / 4),
        pad = 0.012
      x0 = (col + pad + x0 * (1 - 2 * pad)) / 4
      x1 = (col + pad + x1 * (1 - 2 * pad)) / 4
      y0 = 1 - (row + 1 - pad - y0 * (1 - 2 * pad)) / 4
      y1 = 1 - (row + 1 - pad - y1 * (1 - 2 * pad)) / 4
    }
    this.uv.push(x0, y0, x1, y0, x1, y1)
    if (d) this.uv.push(x0, y1)
    const ps = [a, b, c, d]
    for (let n = 0; n < (d ? 4 : 3); n++) {
      const p = ps[n]!,
        f = gain?.[n] ?? 1
      this.pos.push(
        this.current[0] + p[0] * this.c - p[2] * this.s,
        this.current[1] + p[1],
        -this.current[2] - p[0] * this.s - p[2] * this.c
      )
      this.tint.push(k.r * f, k.g * f, k.b * f)
    }
    this.idx.push(i, i + 1, i + 2)
    if (d) this.idx.push(i, i + 2, i + 3)
  }
  // 木料、台基及柱石。每面单独 UV，底部叠一层湿痕。
  box(x: number, y: number, d: number, w: number, h: number, l: number, col: Shade, tile = Tile.Plain, damp = 1) {
    const X = x + w * 0.5,
      Y = y + h * 0.5,
      Z = d + l * 0.5
    x -= w * 0.5
    y -= h * 0.5
    d -= l * 0.5
    const a: P = [x, y, d],
      b: P = [X, y, d],
      c: P = [X, Y, d],
      e: P = [x, Y, d]
    const f: P = [x, y, Z],
      g: P = [X, y, Z],
      k: P = [X, Y, Z],
      j: P = [x, Y, Z]
    const fading: RGBA | undefined = damp !== 1 ? [damp, damp, 1, 1] : undefined
    this.face(a, b, c, e, col, tile, undefined, false, fading)
    this.face(g, f, j, k, col, tile, undefined, false, fading)
    this.face(f, a, e, j, col, tile, undefined, false, fading)
    this.face(b, g, k, c, col, tile, undefined, false, fading)
    this.face(e, c, k, j, col, tile)
    this.face(f, g, b, a, col, tile)
  }
  pole(a: P, b: P, r1: number, r2: number, col: Shade, tile = Tile.Plain, n = 8, caps = false, shade = 1) {
    const v = norm(sub(b, a))
    const axis = norm(cross(v, abs(v[1]) > 0.95 ? [1, 0, 0] : VERTICAL))
    const up = cross(axis, v)
    const at = (p: P, r: number, t: number) => tide(tide(p, axis, r * cos(t)), up, r * sin(t))
    const gain: RGBA | undefined = shade !== 1 ? [shade, shade, 1, 1] : undefined
    let prev = at(a, r1, 0),
      last = at(b, r2, 0)
    for (let j = 0; j < n; j++) {
      const th = ((j + 1) * tau) / n
      const p = at(a, r1, th),
        q = at(b, r2, th)
      this.face(prev, p, q, last, col, tile, [j / n, 0, (j + 1) / n, 1], false, gain)
      if (caps) {
        this.face(p, prev, a, null, col, tile)
        this.face(last, q, b, null, col, tile)
      }
      prev = p
      last = q
    }
  }
  beam(a: P, b: P, w: number, h: number, col: Shade, tile = Tile.Timber) {
    const v = norm(sub(b, a)),
      side = norm(cross(v, abs(v[1]) > 0.96 ? [1, 0, 0] : VERTICAL)),
      up = cross(side, v)
    const corner = (p: P, x: number, y: number) => tide(tide(p, up, (y * h) / 2), side, (x * w) / 2)
    const q = (p: P) => [corner(p, -1, -1), corner(p, 1, -1), corner(p, 1, 1), corner(p, -1, 1)]
    const e = q(a),
      f = q(b)
    for (let j = 0; j < 4; j++) this.face(e[j], e[(j + 1) % 4], f[(j + 1) % 4], f[j], col, tile)
    this.face(e[3], e[2], e[1], e[0], col, tile)
    this.face(f[0], f[1], f[2], f[3], col, tile)
  }
  get empty() {
    return this.pos.length === 0
  }
  finish(mat: T.Material, shadow = true) {
    const geo = new T.BufferGeometry()
    geo.setIndex(this.idx)
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.tint, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    const mesh = new T.Mesh(geo, mat)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    this.pos = []
    this.idx = []
    this.tint = []
    this.uv = []
    return mesh
  }
}

// 一张纹样图集合并瓦、木纹、回纹与窗棂，装饰只占一次绘制。
function canvas2d(w: number, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')!
}
function asTexture(c: Painter, anisotropy = 2) {
  const map = new T.CanvasTexture(c.canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = anisotropy
  return map
}
function buildAtlas() {
  const rnd = seedStream(377),
    w = 384,
    ctx = canvas2d(4 * w)
  function panel(i: Tile, fill: string, draw: () => void) {
    ctx.save()
    ctx.translate((i % 4) * w, floor(i / 4) * w)
    ctx.beginPath()
    ctx.rect(0, 0, w, w)
    ctx.clip()
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, w, w)
    draw()
    ctx.restore()
  }
  const path = (style: string, width: number, points: number[][]) => {
    ctx.lineWidth = width
    ctx.strokeStyle = style
    ctx.beginPath()
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
  }
  function frame(x: number, y: number, sx: number, sy: number, style: string, lw: number) {
    ctx.strokeStyle = style
    ctx.lineWidth = lw
    ctx.strokeRect(x, y, sx, sy)
  }
  function grain(n: number, dark = false) {
    for (let j = 0; j < n; j++) {
      const x = rnd(0, w),
        y = rnd(-w, w),
        r = rnd(0.4, 1.6)
      ctx.fillStyle = dark ? 'rgba(0,0,0,.11)' : rnd() > 0.5 ? 'rgba(0,0,0,.075)' : 'rgba(255,238,181,.055)'
      ctx.fillRect(x, y, r, rnd(6, 320))
    }
  }
  function divs(n: number) {
    for (let j = 0; j <= n; j++) {
      const x = (w * j) / n
      ctx.fillStyle = '#292019'
      ctx.fillRect(x - 2, 0, 5, w)
      ctx.fillStyle = '#ffffe95c'
      ctx.fillRect(x + 3, 0, 2, w)
    }
  }
  function wood() {
    grain(950)
    for (let i = 0; i < 170; i++) {
      const x = rnd(0, w),
        y = rnd(-240, 330)
      ctx.strokeStyle = rnd() > 0.4 ? '#280b021e' : '#ffe2bf26'
      ctx.lineWidth = rnd(0.5, 2.5)
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.bezierCurveTo(x + rnd(-14, 14), y + 120, x + rnd(-5, 5), y + 210, x + rnd(-5, 5), y + 330)
      ctx.stroke()
    }
    for (let i = 0; i < 4; i++) {
      const x = rnd(0, w),
        y = rnd(0, w)
      ctx.strokeStyle = '#21120d2e'
      ctx.lineWidth = 2
      for (let k = 0; k < 4; k++) {
        ctx.beginPath()
        ctx.ellipse(x, y, k * 4 + 2, k * 13 + 9, 0, 0, tau)
        ctx.stroke()
      }
    }
  }
  function weather(n: number, s = 7) {
    for (let j = 0; j < n; j++) {
      const x = rnd(0, w),
        y = rnd(0, w),
        r = rnd(0.5, s)
      ctx.fillStyle = rnd() > 0.45 ? '#1b242b0d' : '#ffffd418'
      ctx.fillRect(x, y, r, r * rnd(0.25, 1.3))
    }
  }
  function cloudMark(cx: number, cy: number, a: number, sc: number, stroke: string) {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(a)
    ctx.scale(sc, sc)
    ctx.strokeStyle = stroke
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(-90, 38)
    ctx.bezierCurveTo(-35, 41, -53, 8, -40, -8)
    ctx.bezierCurveTo(-4, -68, 97, -24, 24, 23)
    ctx.bezierCurveTo(-11, 41, -38, -20, 5, -10)
    ctx.bezierCurveTo(15, -8, 10, 6, 2, 4)
    ctx.moveTo(20, 34)
    ctx.bezierCurveTo(53, 27, 45, -6, 81, -3)
    ctx.stroke()
    ctx.restore()
  }
  panel(Tile.Plain, '#fff', () => {})
  panel(Tile.Timber, '#f0e6db', wood)
  panel(Tile.Granite, '#e8eaed', () => {
    weather(1800, 12)
    weather(3500, 2)
  })
  panel(Tile.Slates, '#9b9fa4', () => {
    for (let j = 0; j <= 14; j++) {
      const x = (j * w) / 14,
        grad = ctx.createLinearGradient(x, 0, x + w / 14, 0)
      ;[
        [0, '#636875'],
        [0.06, '#dedee0'],
        [0.17, '#f6f4f1'],
        [0.22, '#9f9b97'],
        [0.3, '#54545a'],
        [0.37, '#626570'],
        [0.7, '#cdd1d0'],
        [0.95, '#989da4'],
        [1, '#60636a'],
      ].forEach(([u, c]) => grad.addColorStop(u as number, c as string))
      ctx.fillStyle = grad
      ctx.fillRect(x, 0, w / 14 + 0.2, w)
    }
    for (let j = 0; j <= 12; j++) {
      ctx.fillStyle = '#1d223456'
      ctx.fillRect(0, (j * w) / 12, w, 2)
      ctx.fillStyle = '#ebeff929'
      ctx.fillRect(0, (j * w) / 12 - 2, w, 2)
    }
    weather(750)
  })
  panel(Tile.Lattice, '#412b1b', () => {
    frame(190, 190, 0, 0, '#111', 1)
    const glow = ctx.createRadialGradient(190, 210, 15, 190, 210, 240)
    glow.addColorStop(0, '#f2d897')
    glow.addColorStop(0.5, '#d3ae76')
    glow.addColorStop(1, '#614833')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, w)
    for (let x = -1; x < 5; x++)
      for (let y = -1; y < 5; y++) {
        const u = x * 96,
          v = y * 96
        path('#35251b', 8, [
          [u, v + 48],
          [u + 48, v],
          [u + 96, v + 48],
          [u + 48, v + 96],
          [u, v + 48],
        ])
        frame(u + 29, v + 29, 38, 38, '#422a19', 6)
        frame(u, v, 96, 96, '#2c201a', 5)
      }
    frame(10, 10, w - 20, w - 20, '#241815', 22)
    frame(23, 23, w - 46, w - 46, '#6c4d35', 6)
    weather(1400)
  })
  panel(Tile.Planks, '#e7d9c9', () => {
    wood()
    divs(6)
  })
  panel(Tile.Course, '#c6c7c8', () => {
    for (let j = 0; j < 6; j++)
      for (let i = -1; i <= 3; i++) {
        const x = i * 128 + (j % 2) * 64,
          y = j * 64
        const g = round(rnd(199, 248))
        ctx.fillStyle = 'rgb(' + g + ',' + g + ',' + (g - 4) + ')'
        ctx.fillRect(x + 2, y + 2, 125, 61)
        path('#323338', 2.5, [
          [x, y + 64],
          [x, y],
          [x + 128, y],
        ])
        path('#f0f0e8', 1.5, [
          [x + 2, y + 64],
          [x + 2, y + 2],
          [x + 128, y + 2],
        ])
        ctx.fillStyle = '#0a1e2412'
        ctx.fillRect(x + 2, y + 3, 123, rnd(2, 14))
      }
    weather(4000, 8)
  })
  panel(Tile.Ruyi, '#274647', () => {
    frame(12, 16, w - 24, w - 32, '#89552f', 12)
    frame(26, 35, w - 52, w - 70, '#f5bf72', 6)
    cloudMark(115, 135, 0, 0.82, '#f8ce80')
    cloudMark(269, 248, pi, 0.82, '#f8ce80')
    cloudMark(267, 111, 0, 0.8, '#78916e')
    cloudMark(114, 277, pi, 0.8, '#78916e')
    weather(1300)
  })
  panel(Tile.Brocade, '#e0ccb7', () => {
    for (let j = -1; j < 4; j++)
      for (let i = -1; i < 4; i++) cloudMark(i * 128 + (j % 2) * 64, j * 128, 0, 0.7, '#a66a3a')
    grain(500)
  })
  panel(Tile.Moulding, '#d6cfc6', () => {
    frame(17, 17, w - 34, w - 34, '#393d43', 7)
    frame(23, 23, w - 46, w - 46, '#fff8de', 6)
    frame(47, 45, w - 94, w - 90, '#847958', 10)
    frame(53, 51, w - 106, w - 102, '#fffbeb', 8)
    for (let m = 0; m < 2; m++) {
      const a = m * 4,
        sty = m ? '#f8efcc' : '#716a5d'
      cloudMark(183 + a, 152 + a, 0, 1.33, sty)
      cloudMark(200 + a, 246 + a, pi, 1.33, sty)
    }
    weather(1600)
  })
  panel(Tile.Bark, '#d6cbc2', () => {
    wood()
    for (let j = 0; j < 100; j++) {
      const x = rnd(0, w),
        y = rnd(-270, w)
      path('#29241c52', rnd(0.5, 8), [
        [x, y],
        [x + 9, y + 42],
        [x - 2, y + 81],
        [x + 1, y + 120],
        [x - 3, y + 235],
      ])
    }
  })
  panel(Tile.Drum, '#f8e2bf', () => {
    for (let j = 0; j < 24; j++) {
      const y = j * 16
      path('#5e210d89', 3, [
        [0, y],
        [w, y],
      ])
      path('#ffcf8699', 2, [
        [0, y + 3],
        [w, y + 3],
      ])
    }
    divs(14)
  })
  panel(Tile.StonePanel, '#5d5345', () => {
    frame(15, 14, w - 30, w - 28, '#18130c', 17)
    frame(33, 34, w - 66, w - 68, '#f3ce8c', 5)
    frame(55, 57, w - 110, w - 114, '#ab824f', 7)
    for (let i = 0; i < 8; i++) {
      ctx.save()
      ctx.translate(w / 2, w / 2)
      ctx.rotate((i * pi) / 4)
      path('#e8bd74', 5, [
        [0, -32],
        [-30, -80],
        [0, -120],
        [30, -80],
        [0, -32],
      ])
      ctx.restore()
    }
    weather(1600)
  })
  panel(Tile.Scales, '#dfdbce', () => {
    for (let j = 0; j <= 14; j++)
      for (let i = -1; i <= 7; i++) {
        const x = (i + (j % 2) * 0.5) * 64,
          y = j * 30
        ctx.strokeStyle = '#695b47'
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.arc(x, y, 32, pi, 2 * pi)
        ctx.stroke()
      }
  })
  panel(Tile.Sand, '#dddfe0', () => {
    weather(3800, 8)
    grain(300)
  })
  panel(Tile.Flame, '#e8aa54', () => {
    // 绢罩的纸筋、回纹和透光边缘共用原有图集，避免每盏新增几十根细木条。
    const lantern = ctx.createRadialGradient(w * 0.48, w * 0.54, 3, w * 0.51, w * 0.54, w * 0.64)
    lantern.addColorStop(0, '#ffffff')
    lantern.addColorStop(0.32, '#ffecd6')
    lantern.addColorStop(0.66, '#ffb150')
    lantern.addColorStop(0.89, '#9f3618')
    lantern.addColorStop(1, '#551f17')
    ctx.fillStyle = lantern
    ctx.fillRect(0, 0, w, w)
    grain(1480)
    for (let j = 0; j < w; j += 13) {
      path('#ba391f26', 1.5, [
        [0, j],
        [w, j],
      ])
      path('#ffeed442', 1.2, [
        [0, j + 1],
        [w, j + 1],
      ])
    }
    frame(48, 28, 288, 328, '#5f1e10ed', 10)
    frame(63, 39, 258, 306, '#f9b33ab8', 4)
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        ctx.save()
        ctx.translate(w * 0.5, w * 0.5)
        ctx.scale(a, b)
        const corner = [
          [0, -155],
          [53, -114],
          [111, -114],
          [111, -38],
          [144, -13],
        ]
        path('#42190ef2', 11, corner)
        path('#ffb75e8c', 2, corner)
        path('#5d2114e6', 9, [
          [0, -122],
          [0, -100],
          [26, -78],
          [72, -78],
          [72, -142],
          [144, -142],
        ])
        path('#792810f0', 7, [
          [144, -21],
          [124, 4],
          [97, -19],
          [97, -45],
          [111, -45],
        ])
        ctx.restore()
      }
    cloudMark(175, 163, -0.31, 0.78, '#b140123e')
    cloudMark(214, 222, pi - 0.31, 0.77, '#bf521044')
    weather(920, 2.7)
  })
  return asTexture(ctx, 4)
}

function leafCluster(pine = false) {
  const c = canvas2d(256),
    rnd = seedStream(pine ? 34 : 37)
  c.lineCap = 'round'
  for (let i = 0; i < (pine ? 238 : 92); i++) {
    const a = rnd(0, tau),
      r = sqrt(rnd()) * 102
    const x = 128 + cos(a) * r,
      y = 128 + sin(a) * r
    c.save()
    c.translate(x, y)
    c.rotate(a + rnd(-0.73, 0.73) + pi / 2)
    const l = rnd(0.6, 1.13)
    c.scale(l, l)
    c.strokeStyle = '#775438'
    if (pine) {
      c.fillStyle = rnd() > 0.5 ? '#d8e8c0' : '#a7bea4'
      for (let j = 0; j < 8; j++) {
        c.rotate(0.225)
        c.beginPath()
        c.moveTo(-3, 4)
        c.lineTo(0, -26)
        c.lineTo(3, 2)
        c.fill()
      }
    } else {
      c.beginPath()
      c.moveTo(0, 4)
      c.lineTo(0, -18)
      c.lineWidth = 1
      c.stroke()
      const val = rnd(),
        shade = val > 0.8 ? '#ffefb0' : val > 0.36 ? '#ffe187' : '#ffb137'
      c.fillStyle = shade
      c.beginPath()
      c.moveTo(0, -6)
      c.quadraticCurveTo(-13, -9, -15, -20)
      c.quadraticCurveTo(-11, -25, -2, -27)
      c.lineTo(0, -20)
      c.lineTo(3, -26)
      c.quadraticCurveTo(12, -24, 16, -20)
      c.quadraticCurveTo(12, -10, 0, -6)
      c.fill()
      c.strokeStyle = '#e78b32ac'
      c.lineWidth = 0.72
      for (let j = -2; j <= 2; j++) {
        c.beginPath()
        c.moveTo(0, -6)
        c.lineTo(6 * j, -23 + abs(j) * 1.7)
        c.stroke()
      }
    }
    c.restore()
  }
  return asTexture(c)
}

// 低频成分用于灰岩干湿边界，细噪声只影响微小水纹。
function weatherMap() {
  const rnd = seedStream(445),
    N = 256
  const data = new Uint8Array(N * N * 4)
  const grids = [4, 8, 16, 32, 64, 128].map((n) => ({ n, v: Float32Array.from({ length: n * n }, () => rnd()) }))
  function sample(i: number, x: number, y: number) {
    const { n, v } = grids[i]
    const a = (x * n) / N,
      b = (y * n) / N
    const u = floor(a),
      w = floor(b),
      fx = a - u,
      fy = b - w
    const smooth = (t: number) => t * t * (3 - 2 * t)
    const next = (k: number) => (k + 1) % n
    return lerp(
      lerp(v[w * n + u], v[w * n + next(u)], smooth(fx)),
      lerp(v[next(w) * n + u], v[next(w) * n + next(u)], smooth(fx)),
      smooth(fy)
    )
  }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4
      let n = 0,
        g = 1
      for (let i = 0; i < grids.length; i++) {
        n += sample(i, x, y) * g
        g *= 0.58
      }
      data[k] = clamp(round(n * 109), 0, 255)
      data[k + 1] = round(255 * sample(3, x, y))
      data[k + 2] = round(255 * sample(5, x, y))
      data[k + 3] = 255
    }
  const map = new T.DataTexture(data, N, N)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const skySample = `
uniform sampler2D cityHorizon;
uniform sampler2D distantVista;
vec3 readHorizon(vec3 d) {
  float az=atan(d.x,-d.z),el=asin(clamp(d.y,-1.,1.));
  // 拼接线背向进城方向；从正南重新测角，避免 atan 在 ±π 处引入一整圈的采样导数。
  vec2 uv=vec2(az*.152788745+.5,el*.473+.418);
  vec3 c=texture2D(cityHorizon,uv).rgb;
  if(abs(az)>3.02){
    float shift=atan(-d.x,d.z)*.152788745;
    vec3 east=texture2D(cityHorizon,vec2(.98+shift,uv.y)).rgb;
    vec3 west=texture2D(cityHorizon,vec2(.02+shift,uv.y)).rgb;
    c=mix(east,west,smoothstep(-.015,.015,shift));
  }
  vec2 nearUV=vec2(.50+az*.40,el*.91+.358);
  float zone=(1.-smoothstep(.98,1.25,abs(az)))*(1.-smoothstep(.44,.70,abs(el)));
  c=mix(c,texture2D(distantVista,nearUV).rgb,zone);
  return mix(c,vec3(.55,.66,.82),.13*(1.-smoothstep(.03,.31,abs(el))));
}`

function atmosphere(scene: T.Scene, horizon: T.Texture) {
  const clear = { value: 0 },
    storm = { value: 0 }
  const thunderhead = new T.TextureLoader().load(stormUrl)
  thunderhead.colorSpace = T.SRGBColorSpace
  const ridgeline = new T.TextureLoader().load(easternUrl)
  ridgeline.colorSpace = T.SRGBColorSpace
  const sky = new T.Mesh(
    new T.SphereGeometry(600, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      uniforms: {
        cityHorizon: { value: horizon },
        distantVista: { value: horizon.userData.vista },
        clear,
        storm,
        thunderhead: { value: thunderhead },
        ridgeline: { value: ridgeline },
      },
      vertexShader: `
        varying vec3 direction;
        void main(){
          direction=position;
          gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
          gl_Position.z=gl_Position.w;
        }
      `,
      fragmentShader: `
        varying vec3 direction;
        uniform float clear;
        uniform float storm;
        uniform sampler2D thunderhead;
        uniform sampler2D ridgeline;
        // 西方山口的太阳从云隙照进来。用极坐标将钟亭放在西偏南约三十五度。
        vec3 mountains(vec3 v,vec3 sky){
          float west=atan(-v.z,-v.x);
          float el=asin(clamp(v.y,-1.,1.));
          float u=.448+west*.433;
          float y=.321+el*.958;
          float sx=.533+atan(v.z,v.x)*.217;
          vec3 other=texture2D(ridgeline,vec2(clamp(sx,.001,.999),clamp(.33+el*1.02,.001,.999))).rgb;
          float mid=(1.-smoothstep(.926,1.,u))*smoothstep(.0,.087,u);
          vec3 eye=texture2D(thunderhead,vec2(clamp(u,.001,.999),clamp(y,.001,.999))).rgb;
          vec3 color=mix(other,eye,mid);
          float sun=max(0.,dot(v,normalize(vec3(-.922,.367,.15))));
          color+=vec3(1.8,1.13,.52)*(.051*pow(sun,72.)+.47*pow(sun,810.));
          vec3 zenith=mix(vec3(.021,.032,.071),sky*vec3(.095,.152,.233),.36);
          color=mix(color,zenith,smoothstep(.871,1.06,y));
          return mix(vec3(.21,.32,.45),color,smoothstep(-.11,.171,y));
        }
        ${skySample}
        void main(){
          vec3 v=normalize(direction);
          vec3 col=readHorizon(v);
          float ray=max(dot(v,normalize(vec3(-.29,.124,-.96))),0.);
          col*=mix(vec3(.96,.99,1.02),vec3(1.14,1.06,.96),clear);
          col+=vec3(1.,.74,.43)*(.12*pow(ray,11.)+.31*pow(ray,128.));
          if(storm>0.)col=mix(col,mountains(v,col),storm);
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }
      `,
    })
  )
  sky.frustumCulled = false
  sky.renderOrder = 2
  sky.name = '云海与远山'
  scene.background = new T.Color(0xc8d5e2)
  const haze = new T.FogExp2(0xbed0e3, 0.0098)
  scene.fog = haze
  const sunlight = new T.DirectionalLight(0xffd6a8, 2.7)
  const fill = new T.HemisphereLight(0xd1e4ff, 0x948492, 1.63)
  const rim = new T.DirectionalLight(0xbae2ff, 0.61)
  rim.position.set(14, 18, 19)
  sunlight.castShadow = true
  const sc = sunlight.shadow.camera
  Object.assign(sc, { left: -27, right: 27, top: 27, bottom: -27, near: 1, far: 128 })
  sc.updateProjectionMatrix()
  sunlight.shadow.mapSize.set(2048, 2048)
  sunlight.shadow.normalBias = 0.037
  sunlight.shadow.bias = -0.00015
  sunlight.shadow.radius = 1.6
  scene.add(sky, sunlight, sunlight.target, fill, rim)
  // 将光源目标锁定在阴影相机像素格上，跑动与回头时砖缝不会闪烁。
  const sunVector = new T.Vector3(-28, 40, -36)
  const sunRight = new T.Vector3(1, 0, 0).crossVectors(VEC_UP, sunVector).normalize()
  const sunUp = new T.Vector3().crossVectors(sunVector, sunRight).normalize()
  const center = new T.Vector3()
  function update(dt: number, player: T.Vector3, ending: boolean) {
    clear.value = T.MathUtils.damp(clear.value, ending ? 1 : 0, 1.3, dt)
    const depth = -player.z
    const front = T.MathUtils.smoothstep(depth, 291, 324) * (1 - T.MathUtils.smoothstep(depth, 362, 394))
    const f = (storm.value = front * (1 - clear.value))
    sunlight.intensity = 2.7 + clear.value * 0.54 + f * 1.29
    sunlight.color.lerpColors(rgb(0xffd6a8), rgb(0xffd3a2), f)
    fill.intensity = 1.63 + 0.07 * clear.value - 0.27 * f
    fill.color.lerpColors(rgb(0xd1e4ff), rgb(0xb3d6ff), f)
    fill.groundColor.lerpColors(rgb(0x948492), rgb(0x846e75), f)
    rim.color.lerpColors(rgb(0xbae2ff), rgb(0x8ebeff), f)
    haze.color.lerpColors(rgb(0xbed0e3), rgb(0x829bbd), f)
    const basin = T.MathUtils.smoothstep(depth, 135, 157) * (1 - T.MathUtils.smoothstep(depth, 183, 203))
    haze.density = 0.0098 - 0.0016 * f - 0.0025 * basin
    sunVector.set(-28 - 26 * f, 40 - 19 * f, -36 + 44 * f)
    sunRight.crossVectors(VEC_UP, sunVector).normalize()
    sunUp.crossVectors(sunVector, sunRight).normalize()
    const scale = 54 / sunlight.shadow.mapSize.x
    center.copy(player)
    for (const axis of [sunRight, sunUp]) {
      const pos = player.dot(axis)
      center.addScaledVector(axis, round(pos / scale) * scale - pos)
    }
    sunlight.target.position.copy(center)
    sunlight.position.copy(center).add(sunVector)
  }
  return { update, sunlight, clear, storm }
}
const VEC_UP = new T.Vector3(0, 1, 0)

function wetStone(horizon: T.Texture, weather: T.Texture, pressure: T.Texture) {
  const paving = new T.TextureLoader().load(pavingUrl)
  paving.wrapS = paving.wrapT = T.RepeatWrapping
  paving.colorSpace = T.SRGBColorSpace
  paving.anisotropy = 8
  const mat = new T.MeshStandardMaterial({
    map: paving,
    bumpMap: paving,
    bumpScale: 0.18,
    roughness: 0.77,
    metalness: 0.035,
    vertexColors: true,
  })
  mat.onBeforeCompile = (s) => {
    s.uniforms.cityHorizon = { value: horizon }
    s.uniforms.distantVista = { value: horizon.userData.vista }
    s.uniforms.weather = { value: weather }
    s.uniforms.pressure = { value: pressure }
    s.vertexShader =
      'varying vec3 worldStone;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      worldStone=(modelMatrix*vec4(position,1.)).xyz;
    `
      )
    s.fragmentShader =
      'varying vec3 worldStone;\nuniform sampler2D pressure;uniform sampler2D weather;\n' +
      skySample +
      '\n' +
      s.fragmentShader
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      vec3 mottling=texture2D(weather, worldStone.xz*.055).rgb;
      float surface=(mottling.r*.92 + .08*mottling.g);
      float pond=smoothstep(.631,.688,surface);
      float damp=smoothstep(.28,.7,surface);
      diffuseColor.rgb*=mix(1.18,.63,damp);
      roughnessFactor=mix(.86,.38,damp)-pond*.15;
    `
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
      #include <normal_fragment_maps>
      normal=normalize(mix(normal,nonPerturbedNormal,pond*.9));
    `
      )
      .replace(
        '#include <opaque_fragment>',
        `
      vec3 v=normalize(worldStone-cameraPosition);
      vec3 groundN=normalize(vec3((mottling.g-.5)*.016,1.,(mottling.b-.5)*.008));
      vec3 refl=reflect(v,groundN);
      float fres=.07+.51*pow(1.-max(0.,-v.y),4.);
      vec3 mirror=readHorizon(refl);
      float sparkle=pow(max(0.,dot(refl,normalize(vec3(-.29,.124,-.96)))),64.);
      outgoingLight=mix(outgoingLight,mirror*(.52+fres)+vec3(.32,.2,.16)*sparkle,pond*(.19+fres*.56));
      outgoingLight+=vec3(1.,.66,.29)*sparkle*(.05+.14*damp)*(.35+mottling.b);
      outgoingLight*=texture2D(pressure,vec2((worldStone.x+40.)/80.,1.-(10.-worldStone.z)/420.)).rgb;
      #include <opaque_fragment>
    `
      )
  }
  return mat
}

// 靠近水院时才渲染一层倒影。低档仅在守兽飞越水院时启用小尺寸的标准 RGBA8 目标。
function mirroredWater(scene: T.Scene, horizon: T.Texture, weather: T.Texture, timer: { value: number }) {
  const mirror = new Reflector(new T.PlaneGeometry(36, 14), {
    clipBias: 0.0025,
    textureWidth: 768,
    textureHeight: 416,
    multisample: 0,
    shader: {
      uniforms: {
        color: { value: null },
        textureMatrix: { value: null },
        tDiffuse: { value: null },
        weather: { value: null },
        timer: { value: 0 },
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 imageCoord;
        varying vec3 wPosition;
        void main(){
          imageCoord=textureMatrix*vec4(position,1.);
          wPosition=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader: `
        varying vec4 imageCoord;
        varying vec3 wPosition;
        uniform float timer;
        uniform sampler2D weather;
        uniform sampler2D tDiffuse;
        void main(){
          vec2 p=wPosition.xz;
          vec2 dist=texture2D(weather,p*vec2(.02,.067)+vec2(timer*.003,timer*.005)).gb;
          dist+=texture2D(weather,p*.049+vec2(-timer*.008,.01)).gr;
          vec2 uv=imageCoord.xy/imageCoord.w+(dist-1.)*vec2(.013,.026);
          vec3 reflection=texture2D(tDiffuse,uv).rgb;
          float fres=1.-clamp(abs(normalize(wPosition-cameraPosition).y),0.,1.);
          vec3 color=mix(vec3(.023,.165,.154),reflection*vec3(.87,1.,.99),.36+.47*fres*fres*fres);
          float closeEdge=min(-p.y-170.,184.+p.y);
          float rim=1.-smoothstep(.0,.75,closeEdge+dist.g*.3);
          color+=vec3(.08,.21,.19)*rim+vec3(.016,.06,.062)*pow(max(0.,dist.r-.68),3.);
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    },
  })
  const mat = mirror.material as T.ShaderMaterial
  mat.uniforms.timer = timer
  mat.uniforms.weather.value = weather
  mirror.position.set(0, -1.3, -177)
  mirror.rotation.x = -pi / 2
  mirror.name = '沉钟水院 • 镜水'
  const simple = new T.Mesh(
    new T.PlaneGeometry(36, 14).rotateX(-pi / 2).translate(0, -1.3, -177),
    ripplePool(horizon, weather, timer)
  )
  simple.name = '沉钟水院 • 远景'
  scene.add(mirror, simple)
  const target = mirror.getRenderTarget()
  let small = false
  return (player: T.Vector3, rich: boolean, waterShot: boolean) => {
    const distance = abs(player.z + 177)
    mirror.visible = waterShot || (rich && distance < 36)
    const compact = !rich
    if (mirror.visible && small !== compact) {
      small = compact
      target.texture.type = small ? T.UnsignedByteType : T.HalfFloatType
      target.setSize(small ? 448 : 768, small ? 252 : 416)
    }
    simple.visible = !mirror.visible && distance < 102
  }
}

function ripplePool(horizon: T.Texture, weather: T.Texture, timer: { value: number }) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      cityHorizon: { value: horizon },
      distantVista: { value: horizon.userData.vista },
      weather: { value: weather },
      timer,
    },
    vertexShader: `
      varying vec3 poolPoint;
      void main(){
        poolPoint=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec3 poolPoint;
      uniform sampler2D weather;
      uniform float timer;
      ${skySample}
      void main(){
        vec2 p=poolPoint.xz;
        vec2 ripple=texture2D(weather,p*vec2(.021,.084)+vec2(timer*.004,0.)).rg;
        ripple+=texture2D(weather,p.yx*.063+vec2(-timer*.012,.002*timer)).gr;
        vec3 view=normalize(poolPoint-cameraPosition);
        vec3 N=normalize(vec3((ripple.x-1.)*.18,1.,(ripple.y-1.)*.17));
        vec3 refl=reflect(view,N);
        float gl=pow(max(dot(refl,normalize(vec3(-.29,.124,-.96))),0.),120.);
        vec3 deep=vec3(.024,.158,.162)*(.84+ripple.r*.17);
        float edge=smoothstep(0.,2.,min(-170.-p.y,p.y+184.));
        vec3 color=mix(deep,readHorizon(refl),.10+pow(1.-abs(view.y),3.)*.55);
        color+=vec3(.83,.52,.28)*gl+vec3(.06,.13,.14)*(.96+sin(3.*p.x+.16*timer))*(1.-edge);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

// 鸣钟台由青灰玄武岩与嵌入的铸铜组成。位移控制在一厘米内，以免影响脚底与影子的接触。
function altarMaterials(basalt: T.Texture, weather: T.Texture, pressure: T.Texture) {
  const floor = new T.MeshStandardMaterial({
    map: basalt,
    bumpMap: basalt,
    bumpScale: 0.038,
    roughness: 0.78,
    vertexColors: true,
  })
  floor.onBeforeCompile = (s) => {
    s.uniforms.erosion = { value: weather }
    s.uniforms.pressure = { value: pressure }
    s.vertexShader =
      'varying vec3 terrace;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      terrace=position;
    `
      )
    s.fragmentShader =
      'varying vec3 terrace;uniform sampler2D erosion;uniform sampler2D pressure;\n' + s.fragmentShader
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
      // 把岩缝和剥落边角的视差限制在近景，俯视和远景只使用法线与粗糙度。
      vec3 eyesight=normalize(cameraPosition-terrace);
      vec2 slide=eyesight.xz*vec2(-.0022,.0022)/max(.23,eyesight.y);
      slide*=1.-smoothstep(4.,12.,length(cameraPosition-terrace));
      vec2 where=vMapUv;
      float depth=0.;
      for(int i=0;i<4;i++){
        float h=texture2D(map,where).r;
        float cavity=smoothstep(.027,.29,h);
        depth=mix(depth,1.-cavity,.79);
        where=vMapUv+slide*depth;
      }
      vec3 stone=texture2D(map,where).rgb;
      vec3 stain=texture2D(erosion,terrace.xz*.056).rgb;
      float grit=texture2D(erosion,terrace.xz*.43).g;
      float edge=1.-smoothstep(.03,.16,stone.r);
      vec3 contact=texture2D(pressure,vec2((terrace.x+40.)/80.,1.-(10.-terrace.z)/420.)).rgb;
      diffuseColor.rgb*=stone*contact*vec3(.89,.96,1.05);
      diffuseColor.rgb*=(1.-.49*edge)*(.76+.48*stain.r+.11*grit);
    `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.77-(stain.g-.40)*.37+.31*edge-.12*stone.g,.47,.94);
    `
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
      #include <normal_fragment_maps>
      vec3 coarse=mat3(viewMatrix)*vec3((stain.g-.5)*.09,0.,(stain.b-.5)*.13);
      normal=normalize(normal+coarse);
    `
      )
  }
  const metal = new T.TextureLoader().load(bronzeUrl)
  metal.colorSpace = T.SRGBColorSpace
  metal.anisotropy = 8
  metal.wrapS = T.RepeatWrapping
  const casting = new T.MeshStandardMaterial({
    map: metal,
    bumpMap: metal,
    bumpScale: 0.025,
    vertexColors: true,
    roughness: 0.47,
    metalness: 0.52,
  })
  casting.onBeforeCompile = (s) => {
    s.uniforms.oxidation = { value: weather }
    s.fragmentShader =
      'uniform sampler2D oxidation;\n' +
      s.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      vec3 rust=texture2D(oxidation,vMapUv*vec2(1.62,.41)).rgb;
      float polished=smoothstep(.08,.43,diffuseColor.r);
      diffuseColor.rgb*=mix(vec3(.42,.59,.76),vec3(1.14,1.23,1.21),polished)*(.84+.28*rust.g);
      roughnessFactor=clamp(.67-.29*polished+(rust.r-.5)*.41,.31,.79);
    `
      )
  }
  return { floor, casting }
}

type Chunk = {
  mesh: T.Mesh
  d: number
  extent: number
  range: number
  cast: boolean
}
type Wall = { x1: number; x2: number; d1: number; d2: number; y1: number; y2: number }
type LightPoint = { p: P; power: number; switchable: boolean }
type Stain = [number, number, number, number]

class Kit {
  shell = new Batch()
  trim = new Batch()
  gilt = new Batch()
  glow = new Batch()
  paper = new Batch()
  ginkgo = new Batch()
  pine = new Batch()
  streets = new Batch()
  rock = new Batch()
  casting = new Batch()
  constructor(
    readonly rnd: ReturnType<typeof seedStream>,
    readonly walls: Wall[],
    readonly lamps: LightPoint[],
    readonly shade: Stain[],
    readonly boards: Shutter[]
  ) {}
  occlude(x: number, d: number, w: number, l: number) {
    const a = this.shell.world([x - w / 2, 0, d - l / 2]),
      b = this.shell.world([x + w / 2, 0, d + l / 2])
    this.shade.push([min(a[0], b[0]), min(a[2], b[2]), abs(b[0] - a[0]), abs(b[2] - a[2])])
  }
  at(x: number, y: number, d: number, angle: number, draw: () => void) {
    const stack = [
      this.shell,
      this.trim,
      this.gilt,
      this.glow,
      this.paper,
      this.ginkgo,
      this.pine,
      this.streets,
      this.rock,
      this.casting,
    ]
    function nested(i: number) {
      if (i < stack.length) stack[i].at(x, y, d, angle, () => nested(i + 1))
      else draw()
    }
    nested(0)
  }
  bounds(x: number, y: number, d: number, w: number, h: number, l: number) {
    const a = this.shell.world([x - w / 2, y, d - l / 2]),
      b = this.shell.world([x + w / 2, y, d + l / 2])
    if (y < 0.23) this.occlude(x, d, w, l)
    this.walls.push({
      x1: min(a[0], b[0]) - 0.18,
      x2: max(a[0], b[0]) + 0.18,
      y1: a[1] - 0.15,
      y2: a[1] + h + 0.15,
      d1: min(a[2], b[2]) - 0.18,
      d2: max(a[2], b[2]) + 0.18,
    })
  }
}
// 按基座在俯视图中的真实占位绘制湿痕和接触阴影，低画质也保留。
function groundContacts(contact: Painter, shapes: Stain[]) {
  contact.fillStyle = '#fff'
  contact.fillRect(0, 0, 512, 2048)
  contact.save()
  contact.scale(6.4, 2048 / 420)
  contact.translate(40, 10)
  for (const [x, d, w, l] of shapes) {
    for (const margin of [1.38, 0.87, 0.51, 0.26, 0.13, 0.04, 0]) {
      contact.fillStyle = margin > 0.5 ? 'rgba(26,33,44,.047)' : 'rgba(26,33,44,.118)'
      contact.beginPath()
      contact.roundRect(x - margin, d - margin, w + margin * 2, l + margin * 2, min(0.26, margin))
      contact.fill()
    }
  }
  contact.restore()
}
function installDistricts(scene: T.Scene, sky: T.Texture, noise: T.Texture) {
  const chunks: Chunk[] = [],
    walls: Wall[] = [],
    lamps: LightPoint[] = [],
    stains: Stain[] = [],
    boards: Shutter[] = []
  const rnd = seedStream(7721)
  const atlas = buildAtlas()
  const shared = { vertexColors: true, side: T.DoubleSide, map: atlas } as const
  const shell = new T.MeshStandardMaterial({ ...shared, roughness: 0.84 })
  const carvings = new T.TextureLoader().load(carvingsUrl)
  carvings.colorSpace = T.SRGBColorSpace
  carvings.anisotropy = 4
  const gilt = new T.MeshStandardMaterial({
    ...shared,
    roughness: 0.31,
    metalness: 0.51,
    emissive: 0x361c03,
    emissiveIntensity: 0.44,
  })
  const lamp = new T.MeshBasicMaterial(shared)
  const paper = new T.MeshBasicMaterial(shared)
  lamp.color.setRGB(1.4, 1.18, 0.91)
  paper.color.setRGB(0.35, 0.38, 0.49)
  const leavesA = new T.MeshLambertMaterial({
    ...shared,
    map: leafCluster(),
    alphaTest: 0.34,
    emissive: 0xb0520a,
    emissiveIntensity: 0.23,
  })
  const leavesB = new T.MeshLambertMaterial({ ...shared, map: leafCluster(true), alphaTest: 0.27 })
  const wind = { value: 0 }
  for (const leaves of [leavesA, leavesB])
    leaves.onBeforeCompile = (s) => {
      s.uniforms.wind = wind
      s.uniforms.gold = { value: leaves === leavesA ? 1 : 0 }
      s.vertexShader =
        'uniform float wind; varying float glowLeaf;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `
      #include <begin_vertex>
      float branch=dot(position,vec3(.67,.34,-.27));
      float wave=sin(.47*branch+wind*1.17)+.42*sin(2.6*branch+3.19*wind);
      transformed.x+=.097*wave;
      transformed.z+=.036*wave;
      transformed.y+=.046*sin(branch*1.41+wind*2.87);
      glowLeaf=.75+.25*sin(branch*2.55+wave*.7);
    `
        )
      s.fragmentShader =
        'varying float glowLeaf;uniform float gold;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
      float transmission=mix(.037,.36,gold);
      outgoingLight+=diffuseColor.rgb*(transmission*glowLeaf);
      #include <opaque_fragment>
    `
        )
    }
  const contact = canvas2d(512, 2048)
  const pressure = new T.CanvasTexture(contact.canvas)
  const pavement = wetStone(sky, noise, pressure)
  const basalt = new T.TextureLoader().load(basaltUrl)
  basalt.wrapS = basalt.wrapT = T.RepeatWrapping
  basalt.colorSpace = T.SRGBColorSpace
  basalt.anisotropy = 8
  const altar = altarMaterials(basalt, noise, pressure)
  const cliffMap = new T.TextureLoader().load(rockUrl)
  cliffMap.colorSpace = T.SRGBColorSpace
  cliffMap.wrapS = cliffMap.wrapT = T.RepeatWrapping
  const cliff = new T.MeshLambertMaterial({ vertexColors: true, map: cliffMap, side: T.DoubleSide, fog: true })
  cliff.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 rockPosition;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      rockPosition=position;
    `
      )
    s.fragmentShader =
      'varying vec3 rockPosition;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float heightFog=smoothstep(-16.,3.2,rockPosition.y);
      float diffuseMist=smoothstep(28.,142.,length(rockPosition.xz-cameraPosition.xz));
      vec3 haze=mix(vec3(.58,.56,.61),vec3(.33,.48,.69),smoothstep(-.6,.1,normalize(rockPosition-cameraPosition).x));
      float vapor=clamp(.8*(1.-heightFog)+.16*diffuseMist,0.,.88);
      outgoingLight=mix(outgoingLight*vec3(.74,.88,1.17),haze,vapor);
      #include <opaque_fragment>
    `
      )
  }
  // 单张岩色样本叠加区域性磨损与氧化，避免大面积平涂色。
  for (const surface of [shell, gilt]) {
    surface.onBeforeCompile = (shader) => {
      shader.uniforms.age = { value: cliffMap }
      shader.uniforms.oxide = { value: noise }
      shader.uniforms.craft = { value: carvings }
      shader.vertexShader =
        'varying vec3 cityP;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        cityP=position;
        #ifdef USE_INSTANCING
          cityP=(instanceMatrix*vec4(position,1.)).xyz;
        #endif
      `
        )
      shader.fragmentShader =
        'varying vec3 cityP;uniform sampler2D age;uniform sampler2D oxide;uniform sampler2D craft;\n' +
        shader.fragmentShader
          .replace(
            '#include <roughnessmap_fragment>',
            `
        #include <roughnessmap_fragment>
        vec2 projectP=vec2(.21*cityP.x+.12*cityP.z,.19*cityP.y-.14*cityP.z+.06*cityP.x);
        vec3 grain=texture2D(age,projectP).rgb;
        vec3 patina=texture2D(oxide,projectP*.4).rgb;
        float weathering=clamp(.78+grain.g*.93+patina.r*.11,.47,1.25);
        float damp=(1.-smoothstep(-.02,.59,cityP.y))*(.22+.2*patina.r);
        diffuseColor.rgb*=weathering*(1.-damp);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.66,.91,.72),smoothstep(.53,.79,patina.g)*damp);
        roughnessFactor=clamp(roughnessFactor+(grain.r-.22)*.6,.24,.98);
        // 木料、树皮、雕花与砖石在一个着色器内共享实物纹理。其余图案继续使用程序图集。
        vec2 cell=floor(vMapUv*4.);
        vec2 local=fract(vMapUv*4.);
        float id=cell.x+4.*(3.-cell.y);
        bool bark=id==10.;
        bool bricks=id==6.;
        bool guardian=id==9.;
        bool timber=id==1.||id==5.;
        vec2 sheet=vec2(timber||bricks?.50:.0,bark||timber?.50:.0);
        vec3 relief=texture2D(craft,sheet+local*.5).rgb;
        float level=grain.r*.002;
        if(timber){
          diffuseColor.rgb*=mix(vec3(1.),.45+relief*vec3(2.45,5.22,7.6),.77);
          level+=relief.r*.007;
          roughnessFactor=clamp(roughnessFactor-relief.r*.49,.33,.9);
        }
        if(bark){
          diffuseColor.rgb*=.31+relief*vec3(6.7,8.4,9.2);
          level+=relief.r*.048;
        }
        if(bricks||guardian){
          diffuseColor.rgb*=bricks?.22+relief*3.5:.17+relief*2.86;
          level+=relief.r*(bricks?.037:.013);
        }
      `
          )
          .replace(
            '#include <normal_fragment_maps>',
            `
        #include <normal_fragment_maps>
        vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);
        vec3 dx=cross(py,normal),dy=cross(normal,px);
        float determinant=dot(px,dx);
        vec3 reliefNormal=sign(determinant)*(dFdx(level)*dx+dFdy(level)*dy);
        normal=normalize(normal-reliefNormal/max(.000002,abs(determinant)));
      `
          )
    }
  }
  const visible = new T.Group()
  visible.name = '云阙古城'
  scene.add(visible)
  function area(name: string, a: number, b: number, draw: (k: Kit) => void, far = false) {
    const kit = new Kit(rnd, walls, lamps, stains, boards)
    draw(kit)
    function add(buf: Batch, mat: T.Material, range: number, cast: boolean, description: string) {
      if (buf.empty) return
      const mesh = buf.finish(mat, cast)
      mesh.name = name + ' • ' + description
      if (far) {
        mesh.receiveShadow = false
        mesh.castShadow = false
      }
      visible.add(mesh)
      chunks.push({ mesh, d: (a + b) / 2, extent: (b - a) / 2, range: far ? 145 : range, cast: !far && cast })
    }
    add(kit.shell, shell, 136, true, '承重木构与山石')
    add(kit.trim, shell, 64, false, '瓦当与窗棂')
    add(kit.gilt, gilt, 73, false, '青铜饰件')
    add(kit.glow, lamp, 84, false, '长明灯')
    add(kit.paper, paper, 100, false, '灯笼与纱窗')
    add(kit.ginkgo, leavesA, 113, true, '银杏')
    add(kit.pine, leavesB, 113, true, '松枝')
    add(kit.streets, a === 324 ? altar.floor : pavement, 148, false, '青石街')
    add(kit.casting, altar.casting, 95, false, '饕餮云纹铜环')
    add(kit.rock, cliff, 137, true, '云崖')
  }
  let shine = 0
  let shutters: ReturnType<typeof returningMarket>
  function update(dt: number, player: T.Vector3, ending: boolean, rich: boolean) {
    const d = -player.z
    wind.value += min(0.1, dt)
    shutters(dt, player, ending)
    shine = T.MathUtils.damp(shine, ending ? 1 : 0, 2, dt)
    paper.color.setRGB(0.39 + 1.47 * shine, 0.39 + 0.87 * shine, 0.48 + 0.18 * shine)
    lamp.color.setRGB(1.4 + shine * 0.9, 1.18 + shine * 0.3, 0.91)
    for (const c of chunks) {
      const distance = abs(d - c.d) - c.extent
      c.mesh.visible = distance < (rich ? c.range : c.range * 0.78)
      c.mesh.castShadow = c.cast && distance < 44
    }
  }
  // 相机收缩到障碍物前，而非每帧向上百万三角形投射几何射线。
  function cameraLimit(target: T.Vector3, desired: T.Vector3) {
    const x = target.x,
      y = target.y,
      d = -target.z,
      dx = desired.x - x,
      dy = desired.y - y,
      dd = -desired.z - d
    let limit = 1
    const left = min(x, desired.x),
      right = max(x, desired.x),
      a = min(d, -desired.z),
      b = max(d, -desired.z)
    for (const w of walls) {
      if (w.d2 < a || w.d1 > b || w.x2 < left || w.x1 > right) continue
      const x1 = (w.x1 - x) / (dx || 0.00001),
        x2 = (w.x2 - x) / (dx || 0.00001)
      const y1 = (w.y1 - y) / (dy || 0.00001),
        y2 = (w.y2 - y) / (dy || 0.00001)
      const d1 = (w.d1 - d) / (dd || 0.00001),
        d2 = (w.d2 - d) / (dd || 0.00001)
      const enter = max(min(x1, x2), min(y1, y2), min(d1, d2))
      const exit = min(max(x1, x2), max(y1, y2), max(d1, d2))
      if (enter <= exit && enter > 0 && enter < limit) limit = enter
    }
    if (limit < 1) desired.lerp(target, 1 - max(0.1, limit - 0.035))
    const rd = -desired.z
    const up =
      desired.x < -5 && desired.x > -19 && rd > 78 && rd < 148 ? min(6, (rd - 78) * 0.375, (148 - rd) * 0.375) : 0
    desired.y = max(up + 0.45, desired.y)
    return desired
  }
  function sealDistricts() {
    groundContacts(contact, stains)
    pressure.needsUpdate = true
    shutters = returningMarket(scene, boards, shell)
    return lightHalos(scene, lamps)
  }
  return { area, update, cameraLimit, sealDistricts, basalt }
}

function platform(
  k: Kit,
  x0: number,
  x1: number,
  d0: number,
  d1: number,
  y = 0,
  y2 = y,
  style: Shade = 0xe4e4e4,
  wood = false
) {
  const width = x1 - x0,
    depth = d1 - d0
  const A: P = [x0, y, d0],
    B: P = [x1, y, d0],
    C: P = [x1, y2, d1],
    D: P = [x0, y2, d1]
  if (!wood) {
    k.streets.face(A, B, C, D, style, 0, [x0 / 5.4, d0 / 5.4, x1 / 5.4, d1 / 5.4], true)
  } else {
    const n = ceil(depth / 2.6),
      m = ceil(width / 4.3)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const x = lerp(x0, x1, j / m),
          X = x + width / m
        const d = lerp(d0, d1, i / n),
          D = d + depth / n
        const a = lerp(y, y2, i / n),
          b = lerp(y, y2, (i + 1) / n)
        k.shell.face([x, a, d], [x, b, D], [X, b, D], [X, a, d], tint(style, k.rnd(0.87, 1.15)), Tile.Planks)
      }
  }
  const footing = [A, B, C, D]
  for (let j = 0; j < 4; j++) {
    const a = footing[j],
      b = footing[(j + 1) % 4],
      n = max(1, round(hypot(a[0] - b[0], a[2] - b[2]) / 4.2))
    for (let i = 0; i < n; i++) {
      const p = mix(a, b, i / n),
        q = mix(a, b, (i + 1) / n)
      k.shell.face(
        tide(p, VERTICAL, -4),
        tide(q, VERTICAL, -4),
        q,
        p,
        0x88878a,
        Tile.Course,
        undefined,
        false,
        [0.47, 0.47, 0.95, 0.95]
      )
    }
    k.rock.face(
      tide(a, VERTICAL, -28),
      tide(b, VERTICAL, -28),
      tide(b, VERTICAL, -4),
      tide(a, VERTICAL, -4),
      0xdbd3bb,
      0,
      [0, 0, n * 0.31, 1.76],
      true
    )
  }
}
function lamp(k: Kit, x: number, y: number, d: number, s = 1, warm = true) {
  k.at(x, y, d, 0, () => {
    const g = k.trim,
      b = k.gilt,
      glass = warm ? k.glow : k.paper
    k.lamps.push({ p: g.world([0, 1.37 * s, 0]), power: s, switchable: !warm })
    // 按同一条切角轮廓逐层挑出石托。铜箍、压边和底座共边，消除旧柱帽上的穿插。
    function rim(y: number, r: number): P[] {
      const u = r * 0.74
      return [
        [-u, -r],
        [u, -r],
        [r, -u],
        [r, u],
        [u, r],
        [-u, r],
        [-r, u],
        [-r, -u],
      ].map(([x, d]) => [x * s, y * s, d * s] as P)
    }
    let prior = rim(-0.012, 0.381)
    function mould(y: number, r: number, col: Shade, tile = Tile.Granite, damp = 1, batch = g) {
      const cur = rim(y, r)
      for (let j = 0; j < 8; j++) {
        const next = (j + 1) % 8
        batch.face(
          prior[j],
          prior[next],
          cur[next],
          cur[j],
          col,
          j % 2 && tile === Tile.Moulding ? Tile.Granite : tile,
          undefined,
          false,
          [damp, damp, 1, 1]
        )
      }
      prior = cur
    }
    mould(0.086, 0.381, 0x8f887b, Tile.Granite, 0.48)
    mould(0.133, 0.325, 0xaba498)
    mould(0.155, 0.307, 0x776e5f)
    mould(0.281, 0.287, 0xe2d8bb, Tile.Moulding, 0.77)
    mould(0.338, 0.222, 0xbfb5a3)
    mould(0.356, 0.201, 0x795b37, Tile.Plain, 1, b)
    mould(0.384, 0.189, 0x807a72)
    mould(0.795, 0.169, 0xc0b8aa, Tile.Granite, 0.65)
    mould(0.805, 0.193, 0x5d4b32, Tile.Plain, 1, b)
    mould(0.842, 0.211, 0xb99963, Tile.Plain, 1, b)
    mould(0.926, 0.326, 0x918574, Tile.Granite, 0.44)
    mould(0.974, 0.338, 0xc0b7a8)
    mould(0.991, 0.315, 0xb5ab94)
    mould(1.011, 0.308, 0x464e46)
    mould(1.062, 0.254, 0x8a816d)
    mould(1.086, 0.264, BRONZE, Tile.Plain, 0.67, b)
    mould(1.106, 0.211, 0xffcb80, Tile.Plain, 1, b)
    mould(1.132, 0.166, 0x50382c, Tile.Timber)
    for (let i = 0; i < 4; i++)
      g.at(0, 0, 0, pi * 0.5 * i, () => {
        g.face(
          [-0.083 * s, 0.435 * s, -0.19 * s],
          [0.083 * s, 0.435 * s, -0.19 * s],
          [0.076 * s, 0.749 * s, -0.175 * s],
          [-0.076 * s, 0.749 * s, -0.175 * s],
          0xe7dab8,
          Tile.StonePanel
        )
      })
    glass.box(0, 1.37 * s, 0, 0.379 * s, 0.5 * s, 0.379 * s, 0xffd889, Tile.Flame)
    for (const u of [-1, 1])
      for (const v of [-1, 1])
        g.box(0.19 * u * s, 1.37 * s, 0.19 * v * s, 0.046 * s, 0.518 * s, 0.046 * s, 0x603925, Tile.Timber)
    for (const side of [-1, 1]) {
      g.box(0, (1.37 + side * 0.23) * s, 0, 0.447 * s, 0.038 * s, 0.447 * s, 0x61351f, Tile.Timber)
      b.box(0, (1.37 + side * 0.208) * s, 0, 0.434 * s, 0.009 * s, 0.434 * s, 0xe4ab55)
    }
    g.box(0, 1.633 * s, 0, 0.529 * s, 0.045 * s, 0.529 * s, 0x513b30, Tile.Timber)
    for (let face = 0; face < 4; face++) {
      k.at(0, 0, 0, (face * pi) / 2, () => {
        const base = (u: number): P => [u * s * 0.411, s * (1.665 + 0.103 * pow(abs(u), 2.6)), -s * 0.411]
        const shoulder = (u: number): P => [u * s * 0.184, s * 1.803, -s * 0.184]
        const top = (u: number): P => [u * s * 0.067, s * 1.926, -s * 0.067]
        for (let j = 0; j < 4; j++) {
          const u = j * 0.5 - 1,
            v = u + 0.5,
            a = base(u),
            z = base(v)
          const strip: RGBA = [j * 0.25, 0, (j + 1) * 0.25, 1]
          g.face(a, z, shoulder(v), shoulder(u), 0x656a68, Tile.Slates, strip)
          g.face(shoulder(u), shoulder(v), top(v), top(u), 0x7e7862, Tile.Slates, strip)
          const near = tide(a, VERTICAL, -0.03 * s),
            far = tide(z, VERTICAL, -0.03 * s)
          b.face(near, far, z, a, 0xc89047)
          g.face(far, near, [0, 1.61 * s, 0], null, 0x563224, Tile.Timber)
        }
        const tip = base(1),
          elbow = tide(shoulder(1), VERTICAL, 0.014 * s)
        b.pole(tide(tip, VERTICAL, -0.012 * s), elbow, s * 0.023, s * 0.016, BRONZE, Tile.Plain, 5)
        b.pole(elbow, top(1), s * 0.017, s * 0.014, BRONZE, Tile.Plain, 5)
        b.pole(
          tide(tip, VERTICAL, -0.021 * s),
          tide(tip, VERTICAL, 0.074 * s),
          s * 0.032,
          s * 0.008,
          GOLD,
          Tile.Plain,
          5
        )
        b.pole(
          tide(tip, VERTICAL, -0.012 * s),
          tide(tip, VERTICAL, -0.087 * s),
          s * 0.006,
          s * 0.024,
          BRONZE,
          Tile.Plain,
          6,
          true
        )
      })
    }
    const knob = (height: number, h: number, r: number, R: number, col: number) =>
      b.pole([0, height * s, 0], [0, h * s, 0], r * s, R * s, col, Tile.Plain, 9)
    knob(1.922, 1.959, 0.11, 0.077, 0x9a6838)
    knob(1.959, 1.974, 0.077, 0.057, 0xf4c370)
    knob(1.974, 2.009, 0.057, 0.083, 0x84603e)
    knob(2.009, 2.053, 0.083, 0.078, 0xdca04f)
    knob(2.053, 2.104, 0.078, 0.043, 0xe9b566)
    knob(2.104, 2.183, 0.043, 0, 0xffdd90)
  })
}
function rail(k: Kit, a: P, b: P, step = 2.65, s = 1, fancy = true, startPost = true) {
  const delta = sub(b, a),
    L = hypot(...delta),
    m = round(L / step) || 1
  const vertical = abs(delta[2]) > abs(delta[0])
  const g = k.shell,
    t = k.trim
  if (a[1] === 0 && b[1] === 0)
    k.occlude((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, max(0.23, abs(delta[0])), max(0.23, abs(delta[2])))
  for (let j = 0; j <= m; j++) {
    const [x, y, d] = mix(a, b, j / m)
    if (j || startPost) {
      g.box(x, y + 0.53 * s, d, 0.3 * s, 1.06 * s, 0.3 * s, STONE, Tile.Granite, 0.66)
      t.box(x, y + 0.144 * s, d, 0.45 * s, 0.215 * s, 0.45 * s, 0x918778, Tile.Granite)
      t.box(x, y + 0.943 * s, d, 0.39 * s, 0.115 * s, 0.39 * s, LIGHT_STONE, Tile.Granite)
      t.pole([x, y + 1.06 * s, d], [x, y + 1.21 * s, d], 0.19 * s, 0.13 * s, 0xbdafa0, Tile.Granite, 6, true)
    }
    if (j === m) continue
    const p = mix(a, b, j / m),
      q = mix(a, b, (j + 1) / m)
    const band = (height: number) => [tide(p, VERTICAL, height * s), tide(q, VERTICAL, height * s)] as [P, P]
    g.beam(...band(0.13), 0.36 * s, 0.24 * s, STONE, Tile.Granite)
    g.beam(...band(0.81), 0.25 * s, 0.14 * s, LIGHT_STONE, Tile.Granite)
    if (fancy) {
      t.beam(...band(0.46), 0.126 * s, 0.48 * s, 0xa29990, Tile.Granite)
      // 在栏板两侧各嵌一块正向兽面，坡道上的图案沿栏杆倾斜。
      const side = norm(cross(sub(q, p), VERTICAL))
      for (const sign of [-1, 1]) {
        const edge = (u: number, h: number) => tide(tide(mix(p, q, u), side, sign * 0.069 * s), VERTICAL, h * s)
        t.face(
          edge(0.306, 0.245),
          edge(0.694, 0.245),
          edge(0.694, 0.676),
          edge(0.306, 0.676),
          0xe0d8c2,
          Tile.Moulding
        )
      }
      for (const n of [0.25, 0.75]) {
        const [u, h, v] = mix(p, q, n)
        t.box(u, h + 0.55 * s, v, (vertical ? 0.21 : 0.12) * s, 0.58 * s, (vertical ? 0.12 : 0.21) * s, STONE)
      }
    } else {
      const [u, h, v] = mix(p, q, 0.5)
      t.box(u, h + 0.52 * s, v, 0.12 * s, 0.56 * s, 0.12 * s, STONE)
    }
  }
}

// 四面歇山屋顶。檐角起翘、檐口弧和屋脊的弧度独立控制，屋面接缝共用同一条斜脊。
function roof(
  k: Kit,
  y: number,
  w: number,
  l: number,
  rise: number,
  detail = true,
  col: Shade = ROOF,
  ridgeScale = 0.56
) {
  const g = k.shell,
    t = k.trim
  const s = clamp(rise / 2.4, 0.6, 1.7)
  const run = w * ridgeScale
  const profile = (ux: number, uz: number, v: number): P => {
    const x = ux * lerp(w, run, v),
      d = uz * l * (1 - v)
    const lift = pow(abs(ux * uz), 3.2) * rise * 0.36 * pow(1 - v, 2.65)
    const ridge = pow(abs(ux), 4) * rise * 0.072 * v
    return [x, y + rise * (v * 0.19 + v * v * 0.81) + lift + ridge, d]
  }
  const strips = detail ? 6 : 3,
    rows = detail ? 5 : 2
  for (let side = 0; side < 4; side++) {
    const n = side % 2 === 0 ? strips * 2 : strips
    const surf = (u: number, v: number): P =>
      side === 0
        ? profile(u, -1, v)
        : side === 1
          ? profile(1, u, v)
          : side === 2
            ? profile(-u, 1, v)
            : profile(-1, -u, v)
    for (let j = 0; j < n; j++) {
      const a = (2 * j) / n - 1,
        b = (2 * j + 2) / n - 1
      const start = surf(a, 0),
        end = surf(b, 0)
      const reps = side % 2 === 0 ? 2 : 1,
        uv = (j % (n / reps)) / (n / reps)
      for (let h = 0; h < rows; h++) {
        const v = h / rows,
          V = (h + 1) / rows,
          A = surf(a, v),
          B = surf(b, v),
          C = surf(b, V),
          D = surf(a, V)
        g.face(A, B, C, D, col, Tile.Slates, [uv, v, uv + reps / n, V])
      }
      // 厚檐口、瓦当边和鎏金滴水。
      const inner = (p: P): P => [p[0] * 0.955, p[1] - s * 0.27, p[2] * 0.955]
      const bottom = (p: P): P => [p[0] * 0.64, y - s * 0.56, p[2] * 0.64]
      g.face(inner(start), inner(end), end, start, 0x514339, Tile.Planks)
      g.face(bottom(start), bottom(end), inner(end), inner(start), 0x623f2e, Tile.Planks)
      if (detail) {
        t.beam(
          tide(start, VERTICAL, 0.019),
          tide(end, VERTICAL, 0.019),
          0.115 * s,
          0.07 * s,
          0xa1967a,
          Tile.Granite
        )
        const shift = (p: P): P => [p[0] * 0.982, p[1] - 0.125 * s, p[2] * 0.982]
        k.gilt.face(
          shift(start),
          shift(end),
          tide(shift(end), VERTICAL, 0.053 * s),
          tide(shift(start), VERTICAL, 0.053 * s),
          0xe0b871,
          Tile.Plain
        )
      }
    }
    if (detail) {
      const m = side % 2 === 0 ? 24 : 11
      for (let j = 0; j < m; j++) {
        const a = (2 * j + 1) / m - 1
        const next = surf(a, 0),
          inner = surf(a, 0.36)
        const p: P = [next[0] * 0.968, next[1] - 0.25 * s, next[2] * 0.968]
        const q: P = [inner[0], y - 0.57 * s, inner[2]]
        t.beam(p, q, 0.108 * s, 0.123 * s, j % 4 === 0 ? 0x9e5b3a : 0x75422b)
      }
    }
  }
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const q = (v: number) => profile(i, j, v)
      for (let h = 0; h < rows; h++) {
        const p = q(h / rows),
          b = q((h + 1) / rows)
        g.beam(
          tide(p, VERTICAL, 0.075 * s),
          tide(b, VERTICAL, 0.075 * s),
          0.24 * s,
          0.185 * s,
          0x736b5a,
          Tile.Planks
        )
        if (detail)
          k.gilt.beam(
            tide(p, VERTICAL, 0.195 * s),
            tide(b, VERTICAL, 0.195 * s),
            0.072 * s,
            0.067 * s,
            GOLD,
            Tile.Plain
          )
      }
      const a = q(0),
        b: P = [a[0] + i * 0.21 * s, a[1] + 0.32 * s, a[2] + j * 0.17 * s],
        c: P = [b[0] + i * 0.07 * s, b[1] + 0.43 * s, b[2] + j * 0.05 * s]
      g.pole(a, b, 0.2 * s, 0.14 * s, 0x545760, Tile.Plain, 5)
      g.pole(b, c, 0.14 * s, 0.025 * s, BRONZE, Tile.Plain, 5)
      if (detail) {
        const p: P = [a[0] * 0.97, a[1] - 0.28 * s, a[2] * 0.97]
        t.pole(p, tide(p, VERTICAL, -0.58 * s), 0.015 * s, 0.013 * s, 0x402620, Tile.Plain, 4)
        k.gilt.pole(
          tide(p, VERTICAL, -0.58 * s),
          tide(p, VERTICAL, -0.83 * s),
          0.078 * s,
          0.17 * s,
          BRONZE,
          Tile.Plain,
          7,
          true
        )
        t.pole(
          tide(p, VERTICAL, -0.8 * s),
          tide(p, VERTICAL, -1.3 * s),
          0.044 * s,
          0.02 * s,
          0xbb3420,
          Tile.Plain,
          4
        )
      }
    }
  if (ridgeScale < 0.1) {
    g.pole([0, y + rise, 0], [0, y + rise + s * 1.35, 0], 0.25 * s, 0.018 * s, BRONZE, Tile.Plain, 7, true)
  } else
    for (const i of [-1, 1]) {
      const p = profile(i, 0, 1),
        a: P = [0, y + rise + 0.16 * s, 0],
        b: P = [i * run * 0.74, y + rise + 0.17 * s, 0],
        v: P = [p[0], p[1] + 0.16 * s, 0]
      g.beam(a, b, 0.32 * s, 0.36 * s, 0x66656a, Tile.Slates)
      g.beam(b, v, 0.32 * s, 0.36 * s, 0x66656a, Tile.Slates)
      if (detail) {
        k.gilt.beam(
          tide(a, VERTICAL, 0.18 * s),
          tide(b, VERTICAL, 0.18 * s),
          0.155 * s,
          0.09 * s,
          GOLD,
          Tile.Plain
        )
        k.gilt.beam(
          tide(b, VERTICAL, 0.18 * s),
          tide(v, VERTICAL, 0.18 * s),
          0.155 * s,
          0.09 * s,
          GOLD,
          Tile.Plain
        )
        const tail: P = [v[0] + i * 0.25 * s, v[1] + 0.47 * s, 0],
          tip: P = [v[0] - i * 0.12 * s, v[1] + 0.93 * s, 0]
        t.pole(v, tail, 0.26 * s, 0.12 * s, 0x535760, Tile.Plain, 6)
        t.pole(tail, tip, 0.12 * s, 0.04 * s, BRONZE, Tile.Plain, 6)
      }
    }
}

function lantern(k: Kit, x: number, y: number, d: number, s = 1, lit = false) {
  const b = k.trim,
    v = lit ? k.glow : k.paper
  k.at(x, y, d, 0, () => {
    k.lamps.push({ p: b.world([0, -0.6 * s, 0]), power: s * 0.95, switchable: !lit })
    const top: P = [0, 0, 0],
      cap: P = [0, -0.32 * s, 0],
      mid: P = [0, -0.86 * s, 0],
      foot: P = [0, -1.04 * s, 0]
    b.pole(top, tide(cap, VERTICAL, 0.2 * s), 0.015 * s, 0.015 * s, INK, Tile.Plain, 4)
    b.pole(
      tide(cap, VERTICAL, 0.22 * s),
      tide(cap, VERTICAL, 0.09 * s),
      0.128 * s,
      0.15 * s,
      GOLD,
      Tile.Plain,
      7,
      true
    )
    const hue = lit ? 0xff7f30 : 0xf8672f
    v.pole(tide(cap, VERTICAL, 0.105 * s), cap, 0.15 * s, 0.29 * s, hue, Tile.Drum, 9)
    v.pole(cap, mid, 0.29 * s, 0.29 * s, hue, Tile.Drum, 9)
    v.pole(mid, tide(foot, VERTICAL, 0.06 * s), 0.29 * s, 0.15 * s, hue, Tile.Drum, 9)
    b.pole(tide(foot, VERTICAL, 0.07 * s), foot, 0.16 * s, 0.13 * s, GOLD, Tile.Plain, 7, true)
    b.pole(foot, tide(foot, VERTICAL, -0.31 * s), 0.028 * s, 0.071 * s, 0xb13e22, Tile.Plain, 4)
  })
}
function posts(k: Kit, x: number, y: number, d: number, h: number, r: number, detail = true, shade: Shade = RED) {
  const g = k.shell,
    t = k.trim
  const P = (v: number): P => [x, y + v, d]
  g.pole(P(0.24), P(h), r * 1.06, r * 0.89, shade, Tile.Timber, detail ? 10 : 6, false, 0.55)
  g.box(x, y + 0.17, d, r * 3.05, 0.34, r * 3.05, STONE, Tile.Granite)
  if (!detail) return
  t.pole(P(0.33), P(0.52), r * 1.49, r * 1.14, LIGHT_STONE, Tile.Granite, 10, true)
  k.gilt.pole(P(0.52), P(0.6), r * 1.1, r * 1.1, BRONZE, Tile.Plain, 10)
  t.pole(P(h - 0.59), P(h - 0.47), r * 1.04, r * 1.04, JADE, Tile.Brocade, 9)
  for (let i = 0; i < 3; i++) {
    const w = 2.3 * r + i * 0.43,
      l = 2.3 * r + i * 0.32
    t.box(x, y + h - 0.42 + i * 0.17, d, w, 0.17, l, i === 0 ? 0x7b3726 : i === 1 ? 0x37716f : 0x9c5c31, Tile.Ruyi)
  }
}
function facade(
  k: Kit,
  x: number,
  y: number,
  d: number,
  w: number,
  h: number,
  bays: number,
  door = true,
  shutters = false
) {
  const t = k.trim
  for (let i = 0; i < bays; i++) {
    const X = x - w / 2 + ((i + 0.5) * w) / bays,
      b = w / bays
    if (door && i === floor(bays / 2)) {
      for (const sign of [-1, 1]) {
        const xx = X + sign * b * 0.23
        t.box(xx, y + h * 0.5, d - 0.04, b * 0.45, h * 0.95, 0.15, 0x894c35, Tile.Planks, 0.64)
        t.box(xx, y + h * 0.31, d - 0.14, b * 0.41, h * 0.4, 0.05, 0xbf8058, Tile.StonePanel)
        t.box(xx, y + h * 0.74, d - 0.14, b * 0.4, h * 0.34, 0.05, 0x9b7961, Tile.Lattice)
        k.gilt.box(X + sign * 0.12, y + h * 0.47, d - 0.19, 0.104, 0.21, 0.08, GOLD)
      }
    } else {
      k.paper.box(X, y + h * 0.58, d - 0.076, b * 0.79, h * 0.63, 0.13, 0xffce98, Tile.Lattice)
      const hinge = t.world([X, y + h * 0.91, d - 0.235])
      if (shutters && hinge[2] > 78 && hinge[2] < 148 && i % 2 === 1) {
        k.boards.push({ x: hinge[0], h: hinge[1], d: hinge[2], w: b * 0.84, open: 0 })
      }
      t.box(X, y + h * 0.155, d - 0.06, b * 0.84, h * 0.215, 0.12, 0x9a6449, Tile.StonePanel)
      t.box(X, y + h * 0.25, d - 0.123, b * 0.9, 0.106, 0.182, 0xab6846, Tile.Timber)
    }
  }
  t.box(x, y + h * 0.945, d - 0.05, w, 0.16, 0.2, 0x9d5435, Tile.Brocade)
  for (let j = 0; j <= bays; j++)
    t.box(x - w * 0.5 + (j * w) / bays, y + h * 0.5, d - 0.135, 0.14, h, 0.14, 0x643b2b, Tile.Timber, 0.55)
}
function house(
  k: Kit,
  x: number,
  d: number,
  y: number,
  w: number,
  l: number,
  stories: number,
  yaw: number,
  rich = true,
  shed = false
) {
  const rnd = k.rnd
  const h = 3.25 * stories + 0.32
  k.at(x, y, d, yaw, () => {
    const g = k.shell,
      t = k.trim
    const plaster = [0xd7c3a0, 0xb7987a, 0xdfd0b5, 0xc4ab8c][floor(rnd(0, 4))]
    const eave = [0x61707b, 0x5d626d, 0x6f7479, 0x587072][floor(rnd(0, 4))]
    if (rich) k.bounds(0, -0.5, 0, w, h + 1.5, l)
    g.box(0, 0.25, 0, w + 0.53, 0.76, l + 0.46, 0x7d7770, Tile.Course)
    for (let i = 0; i < stories; i++) {
      const Y = i * 3.25 + 0.42
      g.box(0, Y + 1.57, 0, w, 3.14, l, i === 0 && rich ? 0x754f3c : plaster, i ? Tile.Granite : Tile.Planks, 0.68)
      g.box(0, Y + 3, 0, w + 0.42, 0.41, l + 0.47, 0x603728, Tile.Timber)
      if (rich) {
        const bays = max(3, round(w / 2.08))
        facade(k, 0, Y + 0.025, -l / 2, w - 0.27, 2.86, bays, i === 0, i === 0 && !shed)
        if (i > 0) {
          t.box(0, Y - 0.05, -l * 0.5 - 0.45, w + 0.2, 0.21, 1.15, 0x79402c, Tile.Planks)
          for (let j = 0; j <= bays * 3; j++)
            t.box((j / bays / 3 - 0.5) * w, Y + 0.44, -l * 0.5 - 0.95, 0.08, 0.87, 0.08, 0x763827)
          t.box(0, Y + 0.91, -l * 0.5 - 0.95, w + 0.13, 0.11, 0.135, 0x914529)
          t.box(0, Y + 0.31, -l * 0.5 - 0.95, w + 0.07, 0.075, 0.06, 0x844733)
        }
        if (i === 0) for (const sign of [-1, 1]) lantern(k, sign * (w / 2 - 0.74), Y + 2.84, -l * 0.5 - 0.94, 0.85)
      }
      for (const x of [-w / 2, w / 2])
        for (const v of [-l / 2, l / 2]) g.box(x, Y + 1.55, v, 0.28, 3.1, 0.28, 0x5c3323, Tile.Timber)
      if (i < stories - 1) {
        if (rich) roof(k, Y + 3.01, w * 0.5 + 1.17, l * 0.5 + 1.25, 1.16, false, eave)
        else g.box(0, Y + 3.15, 0, w + 0.99, 0.26, l + 1.03, eave, Tile.Slates)
      }
      if (!rich) {
        for (let j = -1; j <= 1; j++) {
          const X = j * w * 0.272
          g.face(
            [X - 0.65, Y + 0.84, -l * 0.5 - 0.03],
            [X + 0.65, Y + 0.84, -l * 0.5 - 0.03],
            [X + 0.65, Y + 2.41, -l * 0.5 - 0.03],
            [X - 0.65, Y + 2.41, -l * 0.5 - 0.03],
            0xa48762,
            Tile.Lattice
          )
        }
      }
    }
    roof(k, h + 0.36, w * 0.5 + 1.13, l * 0.5 + 1.08, max(1.28, w * 0.214), rich, eave)
    if (shed) {
      k.occlude(0, -l * 0.5 - 1.65, w - 1.47, 0.87)
      const pitch = -l * 0.5
      const awning = rnd() > 0.6 ? 0xad5c37 : 0x9c835e
      for (const j of [-1, 1]) {
        const u = j * (w * 0.5 - 0.6)
        t.pole([u, 0, pitch - 2.16], [u, 2.38, pitch - 2.16], 0.07, 0.06, INK, Tile.Timber, 5)
        t.beam([u, 2.3, pitch - 2.16], [u, 2.81, pitch], 0.11, 0.11, INK)
      }
      const outer = pitch - 2.31,
        u = w * 0.5 - 0.23
      t.face([-u, 2.32, outer], [u, 2.32, outer], [u, 2.89, pitch], [-u, 2.89, pitch], awning, Tile.Planks)
      t.face([-u, 2.07, outer], [u, 2.07, outer], [u, 2.321, outer], [-u, 2.321, outer], awning, Tile.Brocade)
      t.box(0, 0.52, pitch - 1.65, w - 1.47, 1.04, 0.84, 0x8d532e, Tile.Planks)
      t.box(0, 1.06, pitch - 1.65, w - 1.1, 0.08, 1.15, 0x9e6743, Tile.Planks)
      stallGoods(k, d, pitch)
    }
  })
}

// 铺面上的器具直接并入所在街区，近看能区分茶罐、茶盏、酒坛和竹篮。
function stallGoods(k: Kit, d: number, pitch: number) {
  const shelf = k.trim,
    trim = k.gilt,
    base = pitch - 1.66
  function vessel(x: number, z: number, s: number, ceramic: Shade, tea: boolean) {
    const profile = tea
      ? [
          [0, 0.19],
          [0.042, 0.23],
          [0.104, 0.23],
          [0.17, 0.284],
          [0.41, 0.271],
          [0.47, 0.205],
          [0.52, 0.195],
        ]
      : [
          [0, 0.17],
          [0.062, 0.21],
          [0.254, 0.33],
          [0.407, 0.35],
          [0.54, 0.29],
          [0.66, 0.132],
          [0.73, 0.136],
        ]
    const p = (y: number): P => [x, 1.11 + y * s, z]
    for (let i = 1; i < profile.length; i++) {
      const [h, r] = profile[i - 1],
        [y, q] = profile[i]
      shelf.pole(p(h), p(y), r * s, q * s, ceramic, Tile.Plain, 14)
    }
    if (tea) {
      for (const [y, r] of [
        [0.044, 0.238],
        [0.17, 0.288],
        [0.375, 0.28],
        [0.514, 0.202],
      ]) {
        trim.pole(p(y), p(y + 0.015), r * s, r * s, BRONZE, Tile.Plain, 14)
      }
      trim.pole(p(0.52), p(0.58), 0.218 * s, 0.17 * s, 0xc09348, Tile.Plain, 14, true)
      trim.pole(p(0.58), p(0.642), 0.034 * s, 0.057 * s, 0xc89b4d, Tile.Plain, 8, true)
    } else {
      shelf.pole(p(0.623), p(0.752), 0.235 * s, 0.12 * s, 0xa43222, Tile.Brocade, 10, true)
      trim.pole(p(0.691), p(0.727), 0.201 * s, 0.172 * s, 0xd3a256, Tile.Plain, 12)
      const tag = (u: number, h: number): P => [x + u * s, 1.11 + h * s, z - 0.349 * s]
      shelf.face(tag(-0.101, 0.361), tag(0, 0.239), tag(0.101, 0.361), tag(0, 0.485), 0xd0350c, Tile.Brocade)
    }
  }
  function cups(x: number, z: number, n: number) {
    for (let j = 0; j < n; j++) {
      const y = 1.11 + j * 0.09,
        r = 0.136
      shelf.pole([x, y, z], [x, y + 0.137, z], 0.068, r, j % 2 ? 0xe4e8d5 : 0xaed6c5, Tile.Plain, 12, true)
      trim.pole([x, y + 0.13, z], [x, y + 0.146, z], r + 0.004, r + 0.005, GOLD, Tile.Plain, 12)
    }
  }
  if (abs(d - 107.4) < 1) {
    for (const x of [-2.82, 0.22, 2.73]) {
      vessel(x - 0.28, base, 0.96, 0x397574, true)
      vessel(x + 0.28, base + 0.104, 0.72, 0xa9cccc, true)
      cups(x + 0.67, base - 0.21, 4)
      cups(x + 0.95, base - 0.107, 2)
      shelf.box(x + 0.182, 1.109, base, 1.93, 0.016, 0.93, 0x682e27, Tile.Brocade)
    }
  } else if (d < 92) {
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.91
      vessel(x, base + 0.03 * cos(i), 0.86 + 0.142 * sin(i * 2.13), i % 3 ? 0x473736 : 0x4b5956, false)
    }
  } else {
    const rng = seedStream(round(d * 3671))
    for (let i = -1; i <= 1; i++) {
      const x = i * 2.64
      shelf.pole([x, 1.1, base], [x, 1.316, base], 0.32, 0.447, 0xa17744, Tile.Drum, 13, true)
      for (let j = 0; j < 17; j++) {
        const a = j * 2.4,
          r = sqrt(j / 17) * 0.34
        const p: P = [x + r * cos(a), 1.47 - r * r * 1.44, base + r * sin(a)]
        const q = tide(p, VERTICAL, 0.084)
        const fruit = i < 0 ? (rng() > 0.4 ? 0xd83818 : 0xde7029) : i === 0 ? 0xe5a028 : 0x93b34e
        shelf.pole(tide(p, VERTICAL, -0.094), p, 0.054, 0.104, fruit, Tile.Plain, 6)
        shelf.pole(p, q, 0.104, 0.069, fruit, Tile.Plain, 6, true)
      }
      shelf.box(x + 1, 1.206, base, 0.67, 0.21, 0.81, 0xa67850, Tile.Planks)
      shelf.box(x + 1, 1.353, base, 0.64, 0.086, 0.76, 0xbd9164, Tile.Brocade)
    }
  }
}

function pavilion(
  k: Kit,
  x: number,
  y: number,
  d: number,
  w: number,
  l: number,
  h: number,
  yaw = 0,
  rich = true,
  tiers = 1
) {
  k.at(x, y, d, yaw, () => {
    const g = k.shell,
      b = k.trim
    for (let j = 0; j < tiers; j++) {
      const base = j * h,
        u = w * pow(0.78, j),
        v = l * pow(0.78, j)
      const r = clamp(min(u, v) * 0.093, 0.15, 0.69)
      if (j) g.box(0, base, 0, u * 2 + 0.88, 0.5, v * 2 + 1, 0x683d2d, Tile.Planks)
      for (const i of [-1, 1]) {
        for (const z of [-1, 1]) {
          posts(k, u * i, base, v * z, h, r, rich)
          if (rich) {
            k.bounds(u * i, base, v * z, r * 2, h, r * 2)
            b.beam(
              [u * i, base + h - 1.92, v * z],
              [u * i - i * 1.8, base + h - 0.34, v * z],
              0.19,
              0.34,
              0x673822,
              Tile.Timber
            )
            b.beam(
              [u * i, base + h - 1.92, v * z],
              [u * i, base + h - 0.34, v * z - z * 1.8],
              0.19,
              0.34,
              0x673822,
              Tile.Timber
            )
            lantern(k, u * i * 0.82, base + h - 0.36, v * z, 0.79 + min(0.56, r))
          }
        }
        g.box(0, base + h - 0.29, v * i, u * 2 + 1.7, 0.64, r * 1.6, 0x753a2b, Tile.Timber)
        g.box(u * i, base + h - 0.29, 0, r * 1.6, 0.64, v * 2 + 1.7, 0x753a2b, Tile.Timber)
        if (rich) {
          b.box(0, base + h - 0.78, v * i, u * 2, 0.21, r * 1.9, 0x965e31, Tile.Timber)
          b.box(u * i, base + h - 0.79, 0, r * 1.7, 0.21, v * 2, 0x876543, Tile.Timber)
          for (let n = 0; n < 8; n++)
            b.box(
              (n - 3.5) * u * 0.244,
              base + h - 0.27,
              v * i + 0.012 * i * r,
              u * 0.24,
              0.46,
              r * 1.71,
              0xffffff,
              Tile.Ruyi
            )
        }
      }
      if (u > 5 && rich) {
        for (const i of [-1, 1]) posts(k, u * i, base, 0, h, r * 0.68, true)
      }
      if (rich) {
        k.bounds(0, base + h - 0.89, 0, 2 * u + 0.9, 3, 2 * v + 0.9)
        for (let i = -4; i <= 4; i++)
          b.box((u * i) / 4, base + h + 0.07, 0, 0.18, 0.33, 2 * v + 0.9, 0x603424, Tile.Timber)
      }
      g.box(0, base + h + 0.21, 0, u * 2 + 0.9, 0.42, 2 * v + 0.79, 0x47291e, Tile.Planks)
      roof(
        k,
        base + h + 0.59,
        u * 1.21 + 0.88,
        v * 1.22 + 0.84,
        clamp(v * 0.59, 1.19, 4.7),
        rich,
        ROOF,
        u / v > 1.25 ? 0.56 : 0.32
      )
    }
  })
}
function gate(k: Kit, d: number, w: number, y: number, tiers = 1, intact = true) {
  const g = k.shell,
    t = k.trim
  const h = 7.55
  pavilion(k, 0, y, d, w, 1.96, h, 0, true, 1)
  if (tiers > 1) {
    g.box(0, y + h + 1.8, d, w * 1.47, 3.45, 3.37, 0x89513a, Tile.Planks)
    k.at(0, y + h + 1.03, d, 0, () => {
      for (const a of [0, pi]) k.at(0, 0, 0, a, () => facade(k, 0, 0.15, -1.695, w * 1.45, 2.46, 5, false))
      roof(k, 3.42, w * 0.9 + 1.17, 3.47, 2.65, true, 0x445465)
    })
  }
  for (const i of [-1, 1]) {
    const support = i * (w + 2.58)
    // 城台两侧从门墩延伸到云层下。桥面下的石砌层与山体重叠，消除仰拍漏光。
    for (let layer = 0; layer < 2; layer++) {
      g.box(
        support,
        y - 2.41 - layer * 4.78,
        d,
        6.22 + layer * 0.3,
        4.85,
        4.95 + layer * 0.41,
        0x7f8188,
        Tile.Course,
        0.75
      )
    }
    crag(k, support, y - 6.11, d, 4.74, 4.68, 34)
    g.box(support, y - 0.14, d, 6.33, 0.28, 5.1, 0x91877e, Tile.Granite)
    if (!intact && i < 0) continue
    g.box(support, y + 2.43, d, 4.84, 4.89, 3.18, 0x877f75, Tile.Course, 0.58)
    g.box(i * (w + 2.58), y + 4.97, d, 5.06, 0.38, 3.55, 0xbdb0a0, Tile.Granite)
    k.bounds(i * (w + 2.58), y, d, 4.74, 5.28, 3.56)
    for (const sign of [-1, 1]) {
      const x = i * (w - 0.46),
        z = d + sign * 1.99
      t.box(x, y + 4.4, z, 0.74, 3.76, 0.056, 0xa83c25, Tile.Brocade)
      k.gilt.box(x, y + 2.48, z, 0.78, 0.13, 0.107, BRONZE)
      t.box(x, y + 4.66, z + sign * 0.055, 0.71, 0.94, 0.05, 0xc49852, Tile.StonePanel)
    }
  }
}
function templeWall(k: Kit, a: P, b: P, h = 2.75) {
  const v = sub(b, a),
    L = hypot(...v)
  const angle = Math.atan2(v[2], v[0])
  k.at(...mix(a, b, 0.5), angle, () => {
    const t = k.trim,
      g = k.shell
    const n = ceil(L / 3.59),
      w = L / n
    g.box(0, h / 2, 0, L, h, 0.44, 0xd8c8aa, Tile.Granite, 0.59)
    g.box(0, h, 0, L + 0.16, 0.21, 0.73, 0x603a2e)
    k.bounds(0, 0, 0, L, h + 0.34, 0.49)
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + w * i + w / 2
      g.box(x, 0.49, 0, w, 0.98, 0.58, STONE, Tile.Course)
      t.box(x - 0.5 * w, h * 0.51, 0, 0.17, h, 0.72, 0x714127, Tile.Timber)
      for (const z of [-1, 1])
        g.face(
          [x - 0.5 * w, h, z * 0.52],
          [x + 0.5 * w, h, z * 0.52],
          [x + 0.5 * w, h + 0.44, 0],
          [x - 0.5 * w, h + 0.44, 0],
          ROOF,
          Tile.Slates
        )
    }
    t.box(0, h + 0.435, 0, L + 0.29, 0.14, 0.17, 0x88877f)
  })
}

// 树皮的浅沟与截面的瘤状凸起共用一条曲线。每根树干沿节点变径，避免上下两段接缝。
function limb(mesh: Batch, points: P[], width: number[], shade: Shade, steps = 8) {
  const rise = norm(sub(points[points.length - 1], points[0]))
  const axis = norm(cross(rise, abs(rise[1]) > 0.83 ? [1, 0, 0] : VERTICAL))
  const up = cross(axis, rise)
  function at(i: number, j: number): P {
    const angle = (j * tau) / steps
    const a = angle + 0.23 * i
    const r = width[i] * (1 + 0.166 * sin(angle * 3 + i * 0.6) + 0.12 * sin(angle * 5 + i * 0.27) - 0.054 * cos(a))
    return tide(tide(points[i], axis, cos(a) * r), up, sin(a) * r)
  }
  for (let i = 1; i < points.length; i++) {
    const top = i / (points.length - 1),
      bottom = (i - 1) / (points.length - 1)
    for (let j = 0; j < steps; j++) {
      const g = 0.81 + 0.18 * sin(j * 1.36)
      mesh.face(
        at(i - 1, j),
        at(i - 1, j + 1),
        at(i, j + 1),
        at(i, j),
        shade,
        Tile.Bark,
        [j / steps, bottom, (j + 1) / steps, top],
        false,
        [g * (i === 1 ? 0.56 : 1), g, g * 1.18, g * 1.14]
      )
    }
  }
}
// 弯曲的锥状枝干连接簇状枝叶，近看可辨银杏扇面。
function tree(k: Kit, x: number, y: number, d: number, height: number, gold = true, far = false) {
  const g = k.shell,
    t = k.trim,
    r = k.rnd,
    leaf = gold ? k.ginkgo : k.pine
  const bark = gold ? 0x79533e : 0x64453b
  const s = height / 9
  const origin: P = [x, y, d]
  const p = (u: number, h: number, v: number): P => [x + u * s, y + h * s, d + v * s]
  const offset = r(0, tau),
    q = p(r(-0.44, 0.44), 1.8, r(-0.58, 0.58)),
    head = p(r(-0.45, 0.68), 4, r(-0.61, 0.71))
  const start = tide(origin, VERTICAL, -0.19)
  if (far) {
    g.pole(start, q, 0.72 * s, 0.46 * s, bark, Tile.Bark, 5, false, 0.47)
    g.pole(q, head, 0.49 * s, 0.36 * s, bark, Tile.Bark, 5)
  } else {
    const pa = tide(mix(start, q, 0.33), [cos(offset), 0, sin(offset)], s * 0.15)
    const pb = tide(mix(q, head, 0.43), [sin(offset), 0, -cos(offset)], s * 0.27)
    const upper = tide(head, [cos(offset), 1.04, sin(offset)], s * 0.74)
    limb(
      g,
      [start, pa, q, pb, head, upper],
      [0.8 * s, 0.57 * s, 0.452 * s, 0.42 * s, 0.31 * s, 0.12 * s],
      0xa1816c,
      11
    )
  }
  if (!far) {
    for (let i = 0; i < 7; i++) {
      const a = (i * tau) / 7,
        b = p(sin(a) * 1.6, 0.04, cos(a) * 1.6)
      const u = tide(origin, VERTICAL, s * 0.81),
        foot = tide(mix(b, u, 0.36), [cos(a), -0.83, -sin(a)], s * 0.22)
      limb(t, [tide(b, VERTICAL, -0.17 * s), foot, u], [0.039 * s, 0.204 * s, 0.32 * s], 0x78503b, 6)
    }
    k.bounds(x, y, d, 0.91 * s, height * 0.47, 0.91 * s)
  }
  function clump(c: P, radius: number) {
    const count = far ? 4 : gold ? 13 : 7
    for (let i = 0; i < count; i++) {
      const a = r(0, tau),
        b = r(0.08, 0.94),
        e = r(0, tau),
        ra = radius * r(0.4, 1)
      const mid: P = [c[0] + cos(e) * ra, c[1] + r(-0.46, 0.51) * radius * (gold ? 1 : 0.53), c[2] + sin(e) * ra]
      const w = radius * r(0.62, 1.11) * (far ? 1.32 : 1)
      const axis: P = [cos(a) * w, 0, sin(a) * w],
        lift: P = [sin(a) * w * b, w * (gold ? 1 - b * 0.55 : 0.24), -cos(a) * w * b]
      const l = tide(mid, axis, -1),
        u = tide(mid, axis, 1)
      const col = gold ? (i % 3 === 0 ? 0xffc060 : i % 3 === 1 ? 0xffe061 : 0xffed92) : i % 2 ? 0x589e73 : 0x46835d
      leaf.face(
        tide(l, lift, -1),
        tide(u, lift, -1),
        tide(u, lift, 1),
        tide(l, lift, 1),
        tint(col, r(0.65, 1.35)),
        0,
        [0, 0, 1, 1],
        true,
        [0.63, 0.66, 1.18, 1.18]
      )
    }
  }
  const count = far ? 5 : gold ? 11 : 8
  for (let n = 0; n < count; n++) {
    const a = offset + n * 2.4,
      length = (gold ? r(2.2, 4.66) : r(1.8, 3.8)) * (1 - 0.72 * pow(n / count, 2))
    const h = 4.32 + (n / count) * 4.6
    const root = mix(q, head, 0.15 + min(1, n / 4) * 0.85),
      base = p(sin(a) * length * 0.54, h * 0.74, cos(a) * length * 0.55)
    const top = p(sin(a) * length, h, cos(a) * length)
    if (far) {
      g.pole(root, base, s * 0.241, s * 0.15, bark, Tile.Bark, 4)
      g.pole(base, top, s * 0.171, s * 0.041, bark, Tile.Bark, 4)
    } else {
      const joint = tide(mix(root, base, 0.43), [cos(a), 0.38, -sin(a)], s * 0.296)
      const fork = tide(mix(base, top, 0.56), [cos(a), -0.37, -sin(a)], -s * 0.324)
      limb(
        g,
        [tide(root, VERTICAL, -0.12 * s), joint, base, fork, top],
        [0.223 * s, 0.192 * s, 0.152 * s, 0.118 * s, 0.032 * s],
        0x936659,
        6
      )
    }
    clump(top, s * (gold ? 1.54 : 1.17) * (far ? 1.21 : 1))
    if (!far) {
      const branch = tide(mix(base, top, 0.65), [cos(a), r(-0.05, 0.84), -sin(a)], 1.55 * s)
      t.pole(base, branch, 0.11 * s, 0.04 * s, bark, Tile.Bark, 4)
      clump(branch, (gold ? 1.05 : 0.87) * s)
    }
  }
}
function crag(k: Kit, x: number, y: number, d: number, w: number, l: number, h: number, far = false) {
  // 山脊与剥落的侧峰使用独立随机流，调整岩壁细节时不改变城内饰物的布局。
  const rnd = seedStream(abs(round(x * 7851 + d * 47500)))
  const green = 0x89c19f,
    granite = 0xf5f2e7
  // 山顶的松林只生成在外边缘，中心留给木构。每株斜松有几簇方向不同的树冠。
  function ridgePine(anchor: P, s: number) {
    if (anchor[1] < -7) return
    const angle = rnd(0, tau)
    const last = tide(tide(anchor, [sin(angle), 0, cos(angle)], s * rnd(0.16, 0.65)), VERTICAL, s)
    if (s > 1.5) k.shell.beam(tide(anchor, VERTICAL, -0.74), last, 0.21, 0.19, 0x674535, Tile.Bark)
    const tint = rgb(rnd() > 0.45 ? 0x406448 : 0x356354)
    for (let j = 0; j < 5; j++) {
      const a = angle + j * 2.43,
        radius = s * rnd(0.42, 1.09)
      const w: P = [sin(a) * radius, 0, cos(a) * radius]
      const mid = tide(tide(last, VERTICAL, -s * rnd(0, 0.78)), w, 0.76)
      const q = tide(mid, VERTICAL, radius * 0.36),
        p = tide(mid, VERTICAL, -radius * 0.67)
      k.pine.face(tide(p, w, -1), tide(p, w, 1), tide(q, w, 1), tide(q, w, -1), tint, 0, [0, 0, 1, 1], true)
    }
  }
  function pillar(cx: number, top: number, cz: number, rx: number, rz: number, depth: number, central: boolean) {
    const layers = far ? (central ? 11 : 7) : central ? 8 : 5,
      m = far ? (central ? 21 : 10) : central ? 15 : 8
    let previous: P[] = []
    const dx = rnd(-rx * 0.76, rx * 0.76),
      dz = rnd(-rz * 0.76, rz * 0.76)
    const crowns = Array.from({ length: m }, () => rnd(0.76, 1.2))
    const variation = Array.from({ length: m }, () => rnd(0.48, 1.26))
    const repeat = max(1, round(((rx + rz) * pi) / 22))
    const serration = Array.from({ length: m }, () => rnd(-0.16, 1.13))
    for (let j = 0; j <= layers; j++) {
      const line: P[] = [],
        v = far ? 1 - pow(1 - j / layers, 1.57) : j / layers
      const rad = far
        ? (central ? 1.61 : 2.61) - (central ? 0.71 : 1.56) * v - (central ? 0.34 : 0.95) * pow(v, 6.4)
        : (central ? 1.19 : 1.29) - 0.38 * v - (central ? 0.175 : 0.43) * pow(v, 13)
      for (let i = 0; i < m; i++) {
        const a = (tau * (i + 0.18 * sin(v * 7 + i))) / m,
          r = (far ? rnd(0.83, 1.14) : rnd(0.92, 1.08)) * rad * crowns[i]
        let offset = j === layers ? rnd(-0.24, 0.12) : rnd(-0.063, 0.051) * depth * (far ? 1 - 0.85 * v : 1)
        if (far) {
          offset -= central ? min(rx, rz) * 0.41 * pow(v, 8) * serration[i] : 0.19 * rx
          if (j < layers) offset += sin(a * 3 + v * 11) * 1.4 * (1 - v)
        }
        line.push([
          cx + sin(a) * r * rx + dx * (1 - v),
          top - depth * (1 - v) + offset,
          cz + cos(a) * r * rz + dz * (1 - v),
        ])
      }
      if (previous.length)
        for (let i = 0; i < m; i++) {
          const n = (i + 1) % m,
            lo = j === layers ? 0.6 : 0.8,
            hi = j === layers ? 1.17 : 0.89
          const color = j >= layers - 1 && rnd() > 0.47 ? green : granite
          k.rock.face(
            previous[i],
            previous[n],
            line[n],
            line[i],
            tint(color, variation[i]),
            0,
            [
              (i * repeat) / m,
              ((far ? 1 - pow(1 - (j - 1) / layers, 1.57) : v - 1 / layers) * depth) / 24,
              ((i + 1) * repeat) / m,
              (v * depth) / 24,
            ],
            true,
            [lo, lo, hi, hi]
          )
        }
      if (far && j === layers - 1)
        for (let n = 0; n < m; n++) {
          if (rnd() > 0.75 && central) ridgePine(line[n], rnd(1.3, 3.4))
        }
      previous = line
    }
    for (let i = 0; i < m; i++)
      k.shell.face(previous[i], previous[(i + 1) % m], [cx, top + 0.1, cz], null, 0x596454, Tile.Granite)
    if (far && central) {
      k.shell.pole(
        [x, y - 1.88, d],
        [x, y - 0.18, d],
        min(w, l) * 0.68,
        min(w, l) * 0.69,
        0x747571,
        Tile.Course,
        10,
        true
      )
      for (let i = 0; i < 7; i++) ridgePine(previous[floor(rnd(0, m))], rnd(1.5, 4.7))
    }
  }
  pillar(x, y, d, w, l, h, true)
  if (w < 3) return
  const n = far ? 10 : 5
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd(-0.2, 0.2)) * tau) / n
    const radius = rnd(0.24, 0.56),
      X = x + sin(a) * w * (far ? 0.84 : 0.91),
      D = d + cos(a) * l * (far ? 0.87 : 0.91)
    const Y = y + min(h / 6, w * 0.97) * rnd(-1.29, far ? 0.35 : 0.068)
    if (abs(X) < 21 && far && D > 32 && D < 245) continue
    pillar(X, Y, D, w * radius, l * radius, h * 0.8, false)
    if (far) {
      ridgePine([X, Y - 0.27, D], rnd(1.73, 4.6))
      continue
    }
    if (i % 3 !== 1) {
      const shade = rnd() > 0.6 ? 0x729253 : 0x4e8557
      for (let j = 0; j < 4; j++) {
        const leafX = X + rnd(-w * 0.08, w * 0.08),
          leafD = D + rnd(-l * 0.09, l * 0.09)
        const u = rnd(0.61, 1.96)
        const angle = rnd(0, tau),
          v: P = [u * sin(angle), 0, u * cos(angle)]
        const origin: P = [leafX, Y - 0.39, leafD],
          tip: P = [leafX, Y + u * 0.87, leafD]
        k.pine.face(
          tide(origin, v, -1),
          tide(origin, v, 1),
          tide(tip, v, 1),
          tide(tip, v, -1),
          shade,
          0,
          [0, 0, 1, 1],
          true
        )
      }
    }
  }
}
function leafLitter(k: Kit, left: number, right: number, z0: number, z1: number, count: number, Y = 0) {
  const r = k.rnd
  for (let i = 0; i < count; i++) {
    const u = r(),
      v = r()
    const x = lerp(left, right, u),
      d = lerp(z0, z1, v),
      a = r(0, tau)
    const size = r(0.028, 0.094)
    const mid: P = [x, Y + r(0.012, 0.023), d],
      lift: P = [cos(a), r(0, 0.46), sin(a)],
      side: P = [-sin(a), 0, cos(a)]
    const head = tide(mid, lift, size * 1.25)
    const gold = r() > 0.51 ? 0xf4bd40 : 0xd48129
    const stem = tide(mid, lift, -size),
      a0 = tide(head, side, -size * 0.73),
      a1 = tide(head, side, size * 0.73)
    const outerL = tide(tide(head, lift, -size * 0.55), side, -size),
      outerR = tide(tide(head, lift, -size * 0.55), side, size)
    const ridge = tide(tide(head, lift, -size * 0.35), VERTICAL, 0.009)
    k.trim.face(stem, outerL, a0, ridge, gold)
    k.trim.face(stem, ridge, a1, outerR, tint(gold, 0.78))
  }
}

type Areas = ReturnType<typeof installDistricts>['area']
function cityStreets(area: Areas) {
  area('断云桥', -9, 24, (k) => {
    platform(k, -4.5, 4.5, -7, 24)
    for (const sign of [-1, 1]) {
      const x = sign * 4.51
      rail(k, [x, 0, -6.76], [x, 0, 23.86], 2.4, 1.07)
      for (const d of [-3.7, 4.4, 14.1, 23.5]) lamp(k, x, 0.23, d, 1.34)
      for (const z of [-4, 20]) crag(k, x * 1.32, -0.45, z, 2.8, 3.5, 23)
      k.trim.box(sign * 3.48, 0.009, 8.5, 0.087, 0.019, 30, 0x685d51)
      k.gilt.box(sign * 3.31, 0.012, 8.5, 0.021, 0.023, 30, BRONZE)
    }
    rail(k, [-4.5, 0, -6.9], [4.5, 0, -6.9], 2, 1)
    tree(k, -7.32, -0.48, 20, 8.7, true)
    tree(k, 5.49, -0.48, -4, 8, false)
    leafLitter(k, -4, 2.9, 5.9, 24, 125)
  })
  area('镇狮山门', 24, 58, (k) => {
    platform(k, -13, 13, 24, 58)
    gate(k, 26, 13.2, 0, 2)
    for (const side of [-1, 1]) {
      const yaw = (-side * pi) / 2,
        x = side * 13.31
      rail(k, [4.6 * side, 0, 24], [side * 12.6, 0, 24])
      templeWall(k, [x, 0, 28], [x, 0, 57])
      for (const n of [32, 51]) {
        k.shell.box(side * 19, -3, n, 12, 5.9, 11, 0x84786a, Tile.Course)
        crag(k, side * 19, -1.61, n, 8.17, 8.38, 39)
        house(k, side * 18.31, n, 0, 9.25, 6.96, k.rnd() > 0.25 ? 2 : 1, yaw, false)
      }
      crag(k, side * 17, -0.12, 41.8, 6.08, 7.71, 33)
      pavilion(k, side * 16.9, 0, 41.8, 4, 2.53, 4.1, yaw, false)
      for (const d of [30, 51, 57]) lamp(k, side * 13.08, 0.02, d, 1.06)
      tree(k, side * 14.12, 0.032, side < 0 ? 48 : 34, k.rnd(9.7, 12.13), side < 0)
      k.trim.box(8.5 * side, 0.012, 41.5, 0.21, 0.032, 29, 0x726358, Tile.Granite)
    }
    leafLitter(k, -12, -2, 34, 56, 154)
    leafLitter(k, -9, 9, 31, 56, 71)
  })
  area('银杏岔路', 58, 78, (k) => {
    platform(k, -18, 18, 58, 78)
    for (const sign of [-1, 1]) {
      const x = 18 * sign
      rail(k, [13 * sign, 0, 58], [x, 0, 58], 2.49, 1.05)
      rail(k, [x, 0, 58], [x, 0, 77.99])
      for (const n of [59.4, 73]) lamp(k, x, 0, n, 1.14)
      house(k, sign * 23.94, 64, -0.67, 10.2, 7.27, 2, (-sign * pi) / 2, true)
      crag(k, sign * 23, -0.73, 65, 8, 12, 26)
    }
    crag(k, -2.42, 0.18, 81.87, 4.24, 5.25, 13)
    k.shell.box(-1.5, -0.6, 80.6, 9, 1.16, 5.22, STONE, Tile.Course)
    tree(k, -2.31, 0.12, 79.94, 14.33, true)
    for (let i = 0; i < 9; i++)
      crag(
        k,
        -4 + k.rnd(-1.1, 4.68),
        k.rnd(0.02, 0.94),
        k.rnd(78.69, 80.43),
        k.rnd(0.5, 1.32),
        k.rnd(0.42, 0.76),
        k.rnd(1.4, 2)
      )
    tree(k, 18.74, -0.12, 61.3, 8.68, true)
    leafLitter(k, -12, 16, 63, 78, 290)
    leafLitter(k, -8, 4, 69, 78, 137)
    rail(k, [-5.9, 0, 78.03], [2.9, 0, 78.03], 2.4, 0.7)
  })
  for (let n = 0; n < 2; n++) {
    const a = 78 + n * 35,
      b = a + 35
    area('银杏长街', a, b, (k) => {
      platform(k, 3, 19, a, b)
      for (const edge of [3, 19]) {
        const sign = edge === 3 ? -1 : 1
        k.trim.box(edge - sign * 0.57, 0.008, (a + b) / 2, 0.21, 0.023, b - a, 0x8b8271, Tile.Granite)
        if (edge === 19) {
          platform(k, 19, 31, a, b, 0, 0, 0x756856)
          for (let j = 0; j < 3; j++) {
            const d = 84.2 + n * 35 + j * 11.6
            const shed = j !== 1 && !(n === 1 && j === 0)
            house(k, 25.52, d, 0, 10.5, 7.23, j === 1 ? 3 : 2, -pi / 2, true, shed)
            if (j !== 2) lamp(k, 19.31, 0.03, d + 5.58, 1.06)
          }
        } else {
          for (let j = 0; j < 3; j++) {
            const d = 84 + n * 35 + j * 11.65
            if (n === 0 && j === 0) continue
            house(k, -1.64, d, 0, 10.14, 6.56, j === 1 ? 2 : 1, pi / 2, true, false)
          }
          platform(k, -6, 3, a, b, -0.011, -0.011, 0x887058)
        }
      }
      if (n === 0) {
        tree(k, 19.61, 0, 93.5, 11.8, true)
        tree(k, 1.88, 0, 101, 8.86, false)
        // 戏幕由高处的滑轮与对街木梁承重，保留底下的冲刺净空。
        k.shell.box(11, 5.04, 107, 18.7, 0.39, 0.42, 0x7b482c, Tile.Timber)
        k.trim.box(11, 4.706, 107, 18.43, 0.25, 0.41, 0xac8056, Tile.Ruyi)
        for (const sign of [-1, 1]) {
          const x = 11 + sign * 8.44
          posts(k, x, 0, 107, 4.97, 0.158, true)
          k.trim.beam([x, 3.32, 107], [x - 1.93 * sign, 4.95, 107], 0.18, 0.26, 0x63381e)
          lantern(k, x - 1.32 * sign, 4.7, 106.73, 0.89, true)
        }
        for (const x of [5.16, 15.02]) {
          k.gilt.pole([x, 4.43, 106.9], [x, 4.43, 107.21], 0.184, 0.184, BRONZE, Tile.Plain, 10, true)
          k.trim.pole([x, 2.83, 107], [x, 4.49, 107], 0.029, 0.04, 0xa43521, Tile.Brocade, 5)
          k.gilt.pole([x, 2.77, 107], [x, 2.89, 107], 0.06, 0.082, BRONZE, Tile.Plain, 6, true)
        }
      } else {
        tree(k, 19.44, 0, 136.41, 12.7, true)
        tree(k, 1.67, 0, 139.73, 11.53, true)
      }
      leafLitter(k, 3.4, 18.9, a, b, 232)
      leafLitter(k, 12.7, 19, a + 7, a + 19, 103)
    })
  }
  area('听风廊', 78, 148, (k) => {
    platform(k, -18, -6, 78, 94, 0, 6, 0xa87650, true)
    platform(k, -18, -6, 94, 132, 6, 6, 0xb98c68, true)
    platform(k, -18, -6, 132, 148, 6, 0, 0xa4704b, true)
    for (const edge of [-18.03, -5.97]) {
      const sign = edge < -10 ? -1 : 1
      for (const [a, b, u, v] of [
        [78, 94, 0, 6],
        [94, 132, 6, 6],
        [132, 148, 6, 0],
      ]) {
        rail(k, [edge, u, a], [edge, v, b], 3, 0.78, false)
        for (const shift of [0.64, 1.18]) {
          k.trim.beam(
            [edge - shift * sign, u + 0.018, a],
            [edge - shift * sign, v + 0.018, b],
            0.16,
            0.052,
            0x604028,
            Tile.Timber
          )
        }
      }
      for (const d of [95, 110, 128]) {
        lamp(k, edge, 6.24, d, 0.98, false)
      }
    }
    for (const d of [99, 128]) {
      pavilion(k, -12, 6, d, 6.43, 2.65, 5.53, 0, true)
    }
    crag(k, -24, 5.79, 114, 7.5, 12, 32)
    pavilion(k, -23, 5.69, 114, 3.72, 3.1, 4.89, pi / 2, true)
    tree(k, -18.96, 5.74, 106, 11, true)
    tree(k, -18.89, 5.78, 121, 9.32, false)
    leafLitter(k, -18, -6, 96, 131, 193, 6)
  })
}

function fountain(area: Areas) {
  area('沉钟水院', 148, 202, (k) => {
    platform(k, -18, 18, 148, 170)
    platform(k, -15, 15, 184, 202)
    for (const sign of [-1, 1]) {
      rail(k, [sign * 18.02, 0, 148], [sign * 18.02, 0, 169.97], 2.7, 0.95)
      rail(k, [sign * 15.02, 0, 184.03], [sign * 15.02, 0, 202], 2.7, 0.95)
      rail(k, [sign * 4.47, 0, 169.96], [sign * 18.02, 0, 169.96], 2.78, 0.89, false, false)
      rail(k, [sign * 4.47, 0, 184.04], [sign * 15.03, 0, 184.04], 2.71, 0.89, false, false)
      rail(k, [sign * 5.26, 0, 202], [sign * 15.02, 0, 202], 2.41, 1)
      platform(k, sign < 0 ? -23 : 18, sign < 0 ? -18 : 23, 150, 195, -0.31, -0.31)
      pavilion(k, sign * 21.16, -0.31, 177, 3.21, 2.49, 5.1, (-sign * pi) / 2, true)
      for (let j = 0; j < 3; j++) {
        const d = 158 + j * 18.1
        lamp(k, sign * (j === 2 ? 15 : 18), 0, d, 1)
      }
      tree(k, sign * 19.38, -0.23, sign === 1 ? 165 : 161, 10.02, sign < 0)
      crag(k, sign * 20, -0.28, 193, 6.2, 10.5, 26)
      tree(k, sign * 16.34, -0.19, 191.1, 10.84, true)
      house(k, sign * 23.63, 192, -0.29, 9.19, 6.3, 2, (-sign * pi) / 2, false)
      for (const shift of [4.47, 13.84]) for (const d of [169.96, 184.04]) lamp(k, sign * shift, 0, d, 0.83)
    }
    k.shell.box(-1.5, 0.059, 148.16, 8.86, 0.127, 0.27, STONE)
    leafLitter(k, -17, -5.7, 150, 168, 156)
    leafLitter(k, 4.2, 13.7, 185, 201, 109)
  })
  area('石拱桥', 202, 214, (k) => {
    platform(k, -5, 5, 202, 214)
    for (const sign of [-1, 1]) {
      rail(k, [sign * 5, 0, 202], [sign * 5, 0, 214], 2.4, 0.98)
      lamp(k, sign * 5, 0.03, 205, 1.06)
    }
  })
}

function forgeDistrict(area: Areas) {
  area('铸剑坊', 214, 246, (k) => {
    platform(k, -16, 16, 214, 246, 0, 0, 0xaeb4bd)
    platform(k, -33, -16, 220, 242)
    const g = k.shell,
      t = k.trim
    for (const sign of [-1, 1]) {
      rail(k, [sign * 5.16, 0, 214], [sign * 16, 0, 214])
      rail(k, [sign * 6.14, 0, 246], [sign * 16, 0, 246])
      for (const d of [214, 245.9]) lamp(k, sign * 14.52, 0.04, d, 0.93)
      k.trim.box(sign * 9, 0.007, 229, 0.28, 0.019, 29, 0x564c46)
      templeWall(k, [sign * 16.42, 0, 214], [sign * 16.42, 0, 220.21], 4.95)
      templeWall(k, [sign * 16.42, 0, 242], [sign * 16.42, 0, 246.21], 4.8)
    }
    templeWall(k, [-33.3, 0, 219.98], [-33.3, 0, 242.16], 3.26)
    for (const d of [219.78, 242.22]) templeWall(k, [-33.3, 0, d], [-16.2, 0, d], 3.26)
    platform(k, 16, 26, 214, 246, 0, 0, 0x777271)
    house(k, 22.48, 231, 0, 21.85, 9.87, 3, -pi / 2, true)
    for (const d of [222, 238]) {
      k.at(18.06, 0, d, 0, () => {
        g.pole([0, 0, 0], [0, 2, 0], 1.97, 1.54, 0x665046, Tile.Course, 12, true)
        g.pole([0, 2, 0], [0, 3.58, 0], 1.54, 0.93, 0x724d39, Tile.Course, 12, true)
        g.pole([0, 3.58, 0], [0, 14.2, 0], 0.92, 0.59, 0x706059, Tile.Course, 10)
        for (const h of [1.29, 1.85, 3.54, 6.75, 10.71, 13.9]) {
          const r = h < 2 ? 1.78 : h < 8 ? 1.07 : 0.79
          t.pole([0, h, 0], [0, h + 0.22, 0], r, r, 0x433727, Tile.Timber, 12, true)
        }
        k.glow.box(-1.82, 0.89, 0, 0.4, 1.27, 1.3, 0xf37421, Tile.Plain)
        k.glow.face(
          [-2.026, 0.255, 0.65],
          [-2.026, 0.255, -0.65],
          [-2.026, 1.525, -0.65],
          [-2.026, 1.525, 0.65],
          0xff8732,
          Tile.Flame,
          [0.32, 0.22, 0.68, 0.78]
        )
        k.lamps.push({ p: g.world([-2.12, 0.9, 0]), power: 2.23, switchable: false })
        for (const m of [-2, -1, 0, 1, 2]) t.box(-2.091, 0.89, m * 0.32, 0.13, 1.46, 0.086, 0x382c2a, Tile.Granite)
        for (const y of [0.211, 1.56]) {
          t.box(-2.065, y, 0, 0.27, 0.143, 1.57, 0x5b4733)
          for (const m of [-0.64, 0, 0.64]) k.gilt.box(-2.204, y, m, 0.06, 0.081, 0.083, BRONZE)
        }
      })
    }
    for (const d of [222, 239]) tree(k, -32.98, 0.01, d, 9.45, d === 222)
    tree(k, -15.41, -0.37, 245.31, 9.54, false)
    leafLitter(k, -32, -21, 220, 242, 157)
  })
  area('望钟城墙', 246, 306, (k) => {
    platform(k, -6, 6, 246, 306)
    for (const x of [-6, 6]) {
      rail(k, [x, 0, 246], [x, 0, 306], 3.2, 1.05, false)
      for (let n = 0; n < 15; n++) {
        const d = 248 + n * 4
        k.shell.box(x, 0.62, d, 0.61, 1.24, 2, 0x888485, Tile.Course, 0.76)
        k.trim.box(x, 1.27, d, 0.68, 0.09, 2.08, LIGHT_STONE, Tile.Granite)
      }
      for (const d of [249, 267.9, 287.8, 304]) lamp(k, x, 0.38, d, 1)
    }
    for (const d of [260, 278, 298]) gate(k, d, 6.54, 0, 1, d !== 278)
  })
  area('剑碑林', 306, 324, (k) => {
    platform(k, -12, 12, 306, 324)
    for (const sign of [-1, 1]) {
      rail(k, [sign * 6.15, 0, 306], [sign * 12, 0, 306])
      rail(k, [sign * 12, 0, 306], [sign * 12, 0, 324])
      crag(k, sign * 15, -0.37, 314, 5.83, 9.65, 25)
      tree(k, sign * 12.98, 0.01, sign < 0 ? 312 : 318, 11.26, sign < 0)
      lamp(k, sign * 11.84, 0, 316, 1.06)
    }
    leafLitter(k, -12, 7, 307, 324, 245)
  })
}

// 归城时窗板逐户推开。记录铰链在街道上的世界坐标，一套几何体供所有铺面使用。
type Shutter = { x: number; h: number; d: number; w: number; open: number }
function returningMarket(scene: T.Scene, boards: Shutter[], surface: T.Material) {
  const b = new Batch()
  b.box(0, -0.5, 0, 0.97, 0.99, 0.078, 0x864733, Tile.Planks, 0.6)
  for (const y of [-0.16, -0.86]) {
    b.box(0, y, 0.045, 0.961, 0.086, 0.062, 0x714324, Tile.Timber)
    for (const x of [-0.415, 0.416]) b.box(x, y, 0.083, 0.044, 0.031, 0.026, 0xd7a865, Tile.Plain)
  }
  b.pole([-0.502, 0, 0], [0.502, 0, 0], 0.069, 0.069, 0xb28a58, Tile.Plain, 6, true)
  const screens = new T.InstancedMesh(b.finish(surface).geometry, surface, boards.length)
  screens.name = '纸窗与铺面'
  screens.castShadow = true
  screens.receiveShadow = true
  screens.frustumCulled = false
  screens.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(screens)
  const pivot = new T.Object3D()
  function mount(s: Shutter, i: number) {
    pivot.position.set(s.x, s.h, -s.d)
    const side = s.x > 10 ? -1 : 1
    pivot.rotation.set(-1.28 * s.open, side * pi * 0.5, 0, 'YXZ')
    pivot.scale.set(s.w, 1.82, 1)
    pivot.updateMatrix()
    screens.setMatrixAt(i, pivot.matrix)
  }
  boards.forEach(mount)
  return (dt: number, player: T.Vector3, ending: boolean) => {
    screens.visible = abs(player.z + 113) < 81
    let changed = false
    for (let i = 0; i < boards.length; i++) {
      const s = boards[i]
      const distance = abs(player.z + s.d)
      const open = ending && (s.open > 0 || distance < 16 + 2.5 * sin(i * 5.31))
      if ((open && s.open === 1) || (!open && s.open === 0)) continue
      s.open = open ? min(1, s.open + dt * (0.75 + 0.24 * sin(i * 2.1))) : 0
      mount(s, i)
      changed = true
    }
    if (changed) screens.instanceMatrix.needsUpdate = true
  }
}
// 铜边、渠水与纸船共用同一条中心线，避免船在拐弯时驶上石板。
export const marketCanal: [number, number][] = [
  [20.4, 84],
  [15, 84],
  [14, 85],
  [14, 100],
  [11.14, 102.86],
  [11.14, 114.8],
  [5.44, 120.5],
  [5.44, 126],
  [6, 126.56],
  [6, 141],
  [5, 142],
  [2.53, 142],
]
function marketWater(scene: T.Scene, weather: T.Texture, timer: { value: number }, horizon: T.Texture) {
  const route = marketCanal,
    half = 0.326
  const gutter = new Batch(),
    rim = new Batch()
  let total = 0
  const tangent = (p: number[], q: number[]) => norm([q[0] - p[0], 0, q[1] - p[1]])
  const normal = route.map((p, j) => {
    const a = tangent(route[max(0, j - 1)], p),
      b = tangent(p, route[min(j + 1, route.length - 1)])
    const dir = norm([a[0] + b[0], 0, a[2] + b[2]]),
      k = j ? 1 / max(0.69, dir[0] * a[0] + dir[2] * a[2]) : 1
    return [-dir[2] * k, 0, dir[0] * k] as P
  })
  const point = (i: number, m: number, y = 0.017): P => tide([route[i][0], y, route[i][1]], normal[i], m)
  for (let i = 1; i < route.length; i++) {
    const length = hypot(...sub(point(i, 0), point(i - 1, 0)))
    gutter.face(
      point(i - 1, half),
      point(i - 1, -half),
      point(i, -half),
      point(i, half),
      0xffffff,
      Tile.Plain,
      [1, total, 0, total + length],
      true
    )
    for (const sign of [-1, 1]) {
      const a = point(i - 1, sign * (half + 0.018), 0.019),
        b = point(i, sign * (half + 0.018), 0.019)
      rim.beam(a, b, 0.061, 0.035, 0x836448)
      const n = max(1, round(length / 0.94))
      for (let j = 0; j < n; j++) {
        const p = mix(a, b, j / n)
        rim.box(p[0], 0.042, p[2], 0.071, 0.019, 0.071, 0xe0b35c)
      }
    }
    total += length
  }
  const lining = rim.finish(
    new T.MeshStandardMaterial({
      metalness: 0.35,
      roughness: 0.54,
      vertexColors: true,
      side: T.DoubleSide,
    }),
    false
  )
  const current = gutter.finish(
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: {
        weather: { value: weather },
        timer,
        cityHorizon: { value: horizon },
        distantVista: { value: horizon.userData.vista },
      },
      vertexShader: `
      varying vec2 along;
      varying vec3 canalPoint;
      void main(){along=uv;canalPoint=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
      fragmentShader: `
      varying vec2 along;
      varying vec3 canalPoint;
      uniform sampler2D weather;
      uniform float timer;
      ${skySample}
      void main(){
        vec2 uv=vec2(along.x*.36,(along.y-.91*timer)*.196);
        vec3 a=texture2D(weather,uv*.68).rgb;
        vec3 b=texture2D(weather,uv*vec2(.96,1.84)+vec2(a.r*.039,-timer*.103)).rgb;
        float edge=smoothstep(.31,.48,abs(along.x-.5));
        vec3 view=normalize(canalPoint-cameraPosition);
        vec3 n=normalize(vec3((a.g+b.r-1.)*.24,1.,(a.r+b.g-1.)*.18));
        vec3 refl=reflect(view,n);
        float spec=pow(max(0.,dot(refl,normalize(vec3(-.29,.124,-.96)))),98.);
        float fres=.13+.59*pow(1.-abs(view.y),2.85);
        vec3 water=mix(vec3(.009,.079,.084),vec3(.046,.196,.19),a.r);
        water=mix(water,readHorizon(refl),fres);
        water+=vec3(1.,.66,.29)*spec+vec3(.37,.58,.51)*smoothstep(.706,.902,a.g*.42+b.g*.58);
        gl_FragColor=vec4(water*(1.-edge*.66),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    }),
    false
  )
  lining.name = '水栅铜槽'
  current.name = '银杏街 • 引水渠'
  scene.add(lining, current)
  return (player: T.Vector3) => {
    lining.visible = current.visible = abs(player.z + 113) < 63
  }
}
// 炉道间的飘炭由顶点程序控制，不在每一帧创建或销毁对象。
function forgeSparks(scene: T.Scene, timer: { value: number }) {
  const r = seedStream(7814)
  const geometry = new T.BufferGeometry(),
    positions: number[] = [],
    noise: number[] = []
  for (let i = 0; i < 112; i++) {
    positions.push(15.95 + r(-0.2, 0.16), r(0.38, 1.25), -(i % 2 ? 238 : 222) + r(-0.55, 0.55))
    noise.push(r(0, tau), r(0.36, 1.43), r(0.87, 2.15))
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('noise', new T.Float32BufferAttribute(noise, 3))
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { timer },
    vertexShader: `
      uniform float timer;
      attribute vec3 noise;
      varying float heat;
      void main(){
        float t=fract(timer*noise.y*.57+noise.x);
        float gust=sin(timer+noise.x+t*4.);
        vec3 p=position+vec3(-t*(noise.z+.54*gust),t*t*2.31+t*.72,t*gust*.63);
        vec4 view=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(26.*noise.z/max(.5,-view.z),1.,9.);
        heat=smoothstep(0.,.12,t)*(1.-smoothstep(.43,.98,t));
      }
    `,
    fragmentShader: `
      varying float heat;
      void main(){
        float shape=1.-smoothstep(0.,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(vec3(2.1,.73,.12),heat*shape);
      }
    `,
  })
  const sparks = new T.Points(geometry, mat)
  sparks.name = '铸剑炉 • 炭火'
  scene.add(sparks)
  return (player: T.Vector3) => {
    sparks.visible = abs(player.z + 230) < 44
  }
}

// 条幅在远处标出不同铺面。正反两面的字都按行人看到的方向排布。
function streamers(scene: T.Scene, timer: { value: number }) {
  const names = ['酒', '茶', '鳶', '宿']
  const colors = ['#9c4127', '#16434a', '#68402e', '#b2894a']
  const fabric = canvas2d(1024, 704)
  const cloth = new Batch(),
    fittings = new Batch()
  for (let i = 0; i < 4; i++) {
    fabric.save()
    fabric.translate(256 * i, 0)
    fabric.fillStyle = colors[i]
    fabric.fillRect(0, 0, 256, 704)
    fabric.strokeStyle = '#e9c37f'
    fabric.lineWidth = 4
    fabric.strokeRect(16, 18, 224, 664)
    fabric.lineWidth = 1.4
    fabric.strokeRect(22, 25, 212, 650)
    for (let j = 0; j < 4; j++) {
      const y = j % 2 === 0 ? 74 : 622,
        x = j < 2 ? 61 : 195
      fabric.beginPath()
      fabric.arc(x, y, 17, 0, tau)
      fabric.stroke()
    }
    fabric.beginPath()
    fabric.ellipse(128, 320, 101, 148, 0, 0, tau)
    fabric.stroke()
    fabric.textAlign = 'center'
    fabric.textBaseline = 'middle'
    fabric.fillStyle = '#fff0c8'
    fabric.font = 'bold 178px KaiTi, STKaiti, SimSun, serif'
    fabric.fillText(names[i], 128, 324, 179)
    fabric.font = 'bold 47px KaiTi, STKaiti, SimSun, serif'
    fabric.fillText('雲 闕', 128, 547, 156)
    fabric.restore()
    const x = i === 2 ? 2.63 : 19.43,
      d = [81.06, 104.42, 116.44, 128.16][i],
      top = i === 2 ? 3.56 : 4.18,
      w = 0.79
    const start: P = [x + (i === 2 ? -1.37 : 2.29), top + 0.16, d],
      end: P = [x + (i === 2 ? 0.55 : -0.55), top + 0.16, d]
    fittings.pole(start, end, 0.046, 0.048, 0x77482d, Tile.Plain, 7, true)
    for (const side of [-1, 1]) {
      fittings.pole(
        [x + side * 0.31, top + 0.18, d],
        [x + side * 0.31, top - 0.044, d],
        0.018,
        0.019,
        0xc28c53,
        Tile.Plain,
        4
      )
      const at = (t: number, s: number): P => [x + w * side * s, top - 2.09 * t, d + side * 0.013]
      for (let row = 0; row < 8; row++) {
        const v = row / 8,
          V = v + 0.125
        // 深度正向朝北，面朝入城与离城方向分别书写。
        cloth.face(
          at(V, -0.5),
          at(V, 0.5),
          at(v, 0.5),
          at(v, -0.5),
          0xeee6df,
          Tile.Plain,
          [i / 4 + 0.002, 1 - V, (i + 1) / 4 - 0.002, 1 - v],
          true,
          [0.82, 0.86, 1, 1]
        )
      }
    }
  }
  const brackets = fittings.finish(new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }), false)
  const fabricMat = new T.MeshBasicMaterial({ map: asTexture(fabric), vertexColors: true })
  fabricMat.onBeforeCompile = (s) => {
    s.uniforms.timer = timer
    s.vertexShader =
      'uniform float timer;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float swing=sin(timer*2.12+position.z+uv.y*3.2);
      transformed.z+=(.161*swing+.04*cos(timer*2.87+uv.y*8.))*(1.-uv.y);
      transformed.y+=.033*swing*(1.-uv.y);
    `
      )
  }
  const flags = cloth.finish(fabricMat, false)
  flags.name = '酒旗与店幡'
  brackets.name = '幡架'
  scene.add(brackets, flags)
  return (player: T.Vector3) => {
    flags.visible = brackets.visible = abs(player.z + 110) < 64
  }
}

// 湿爪印和拖绳痕随路线出现，归城时逐渐干透。它们不会发光，不与战斗预警混淆。
function crossingTraces(scene: T.Scene) {
  const c = canvas2d(512, 256),
    r = seedStream(412)
  function pad(x: number, y: number, w: number, h: number, turn: number) {
    c.save()
    c.translate(x, y)
    c.rotate(turn)
    c.beginPath()
    for (let j = 0; j <= 32; j++) {
      const a = (j * tau) / 32,
        edge = r(0.92, 1.12)
      const u = cos(a) * w * edge,
        v = sin(a) * h * edge
      if (!j) c.moveTo(u, v)
      else c.lineTo(u, v)
    }
    c.closePath()
    c.fillStyle = 'rgba(54,39,32,.87)'
    c.fill()
    c.restore()
  }
  pad(127, 164, 59, 38, 0)
  for (const [x, y, turn] of [
    [51, 119, -0.43],
    [98, 76, -0.15],
    [154, 72, 0.11],
    [195, 115, 0.39],
  ]) {
    pad(x, y, 17, 25, turn)
    c.beginPath()
    c.moveTo(x + 17 * turn, y - 23)
    c.lineTo(x + 39 * turn, y - 52)
    c.lineTo(x + 16 * turn + 7, y - 29)
    c.fillStyle = '#44332a'
    c.fill()
  }
  for (let j = 0; j < 57; j++) {
    c.strokeStyle = r() > 0.5 ? '#72544b95' : '#3e241a98'
    c.lineWidth = r(0.7, 4)
    const x = r(298, 466)
    c.beginPath()
    c.moveTo(x, 0)
    c.quadraticCurveTo(x + r(-6, 6), r(75, 190), x, 256)
    c.stroke()
  }
  c.globalCompositeOperation = 'destination-out'
  for (let j = 0; j < 3200; j++) {
    c.fillStyle = r() > 0.65 ? '#000' : '#0009'
    c.fillRect(r(0, 512), r(0, 256), r(0.3, 4), r(0.7, 6))
  }
  const marks = new Batch()
  function track(x: number, d: number, turn: number, opacity: number) {
    const size = r(0.53, 0.74)
    marks.at(x, 0.007, d, turn, () => {
      marks.face(
        [-size, 0, -size],
        [size, 0, -size],
        [size, 0, size],
        [-size, 0, size],
        tint(0xffffff, opacity),
        Tile.Plain,
        [0, 0, 0.499, 1],
        true
      )
    })
  }
  for (let i = 0; i < 10; i++) {
    const x = 11.9 + 0.95 * sin(i * 0.79) + 0.57 * (i % 2 ? 1 : -1)
    track(x, 80.4 + i * 2.36, -0.19 * cos(i * 0.68), r(0.64, 1.26))
  }
  for (let i = 0; i < 7; i++)
    track(-3.16 + 0.62 * (i % 2 ? 1 : -1), 283.1 + i * 2.1, r(-0.12, 0.24), r(0.69, 1.22))
  function abrasion(x0: number, x1: number, d0: number, d1: number, y: number) {
    const n = ceil((d1 - d0) / 1.37)
    let prev = x0
    for (let i = 1; i <= n; i++) {
      const x = lerp(x0, x1, i / n) + 0.36 * sin(i * 0.74),
        u = lerp(d0, d1, (i - 1) / n),
        v = lerp(d0, d1, i / n)
      const w = 0.108 + 0.026 * sin(i * 2.751)
      marks.face(
        [prev - w, y, u],
        [prev + w, y, u],
        [x + w, y, v],
        [x - w, y, v],
        0xceaa86,
        Tile.Plain,
        [0.51, 0.004, 0.998, 0.996],
        true
      )
      prev = x
    }
  }
  abrasion(-15.41, -11.7, 96, 128, 6.013)
  abrasion(-15.17, -11.3, 96, 128, 6.013)
  abrasion(1.04, 1.31, 286, 302, 0.011)
  abrasion(2.68, 2.95, 286, 302, 0.011)
  const inkMarks = new T.MeshBasicMaterial({
    map: asTexture(c),
    vertexColors: true,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  })
  const traces = marks.finish(inkMarks, false)
  traces.name = '爪痕与车辙'
  scene.add(traces)
  return (player: T.Vector3, clear: number) => {
    inkMarks.opacity = 0.42 * (1 - clear)
    traces.visible = clear < 0.98 && (abs(player.z + 104) < 66 || abs(player.z + 289) < 44)
  }
}

function bronzeSeal(k: Kit, d: number, r: number) {
  const segments = r > 8 ? 192 : 96
  const point = (radius: number, a: number, h: number): P => [cos(a) * radius * r, h, d + sin(a) * radius * r]
  const trim = (a: number, b: number, top: number, bottom: number, color: number) => {
    for (let i = 0; i < segments; i++) {
      const lo = (i * tau) / segments,
        hi = ((i + 1) * tau) / segments
      k.gilt.face(
        point(a, lo, top),
        point(b, lo, bottom),
        point(b, hi, bottom),
        point(a, hi, top),
        color,
        Tile.Granite
      )
    }
  }
  function frieze(a: number, b: number, repeats: number, phase: number) {
    // 让兽纹在每一圈都以相同的弧长比例重复，接缝避开四面主轴。
    for (let i = 0; i < segments; i++) {
      const lo = (i * tau) / segments,
        hi = ((i + 1) * tau) / segments
      const h = 0.016
      k.casting.face(
        point(b, lo, h),
        point(b, hi, h),
        point(a, hi, h),
        point(a, lo, h),
        0xfff1dc,
        0,
        [phase + (i * repeats) / segments, 0, phase + ((i + 1) * repeats) / segments, 1],
        true
      )
    }
    const w = min(0.005, (b - a) * 0.15)
    trim(a - w, a, 0.002, 0.019, 0x765844)
    trim(b, b + w, 0.019, 0.002, 0x967046)
  }
  frieze(0.129, 0.184, 6, 0.5)
  frieze(0.603, 0.66, 24, 0.16)
  frieze(0.899, 0.946, 36, 0.5)
  for (const a of [0.107, 0.206, 0.365, 0.584, 0.679, 0.889, 0.974]) {
    const w = a === 0.365 ? 0.0046 : 0.0026
    trim(a - w, a, 0.002, 0.015, 0x554439)
    trim(a, a + w, 0.015, 0.012, 0xe6b96c)
    trim(a + w, a + 2 * w, 0.012, 0.002, 0x77614c)
  }
}
function towerDistrict(area: Areas) {
  area('鸣钟台', 324, 362, (k) => {
    platform(k, -19, 19, 324, 362, 0, 0, 0xf5f4ee)
    bronzeSeal(k, 343, 14.92)
    for (const sign of [-1, 1]) {
      rail(k, [sign * 19, 0, 324], [sign * 19, 0, 362], 2.9, 0.95)
      rail(k, [sign * 12.03, 0, 324], [sign * 19, 0, 324], 2.25, 0.95)
      rail(k, [sign * 7.09, 0, 362], [sign * 19, 0, 362], 2.46, 0.95)
      for (const z of [324.24, 333.4, 343.1, 352.75, 361.8]) lamp(k, sign * 19.06, 0.23, z, 1.21)
      for (const d of [323.84, 362.17]) lamp(k, sign * (d < 327 ? 12.27 : 8.03), 0, d, 1.22)
      const hx = sign * (sign === 1 ? 21.35 : 19.48),
        hd = sign === 1 ? 335.2 : 318.94
      crag(k, hx, 0.11, hd, 5.05, 7.42, 35)
      tree(k, hx, 0.12, hd, sign === 1 ? 13.74 : 18.32, true)
      leafLitter(k, sign === 1 ? 10 : -18, sign === 1 ? 18 : -10, 326, 360, 173)
    }
    leafLitter(k, -18, 18, 324, 362, 165)
  })
  area('归钟道', 362, 382, (k) => {
    platform(k, -7, 7, 362, 382)
    for (const i of [-1, 1]) {
      rail(k, [i * 7, 0, 362], [i * 7, 0, 382])
      for (const d of [367, 375]) lamp(k, i * 7, 0.31, d, 1.1)
    }
  })
  area('归钟楼', 382, 402, (k) => {
    platform(k, -12, 12, 382, 402)
    for (const i of [-1, 1]) {
      rail(k, [7.02 * i, 0, 382], [12 * i, 0, 382])
      rail(k, [12 * i, 0, 382], [12 * i, 0, 402])
      lamp(k, 12 * i, 0.18, 387, 1.18)
      tree(k, 12.83 * i, -0.39, 396, 11.38, i < 0)
      crag(k, 15 * i, -0.49, 396, 4.41, 7.3, 27)
    }
    rail(k, [-12, 0, 402], [12, 0, 402], 2.4, 1.02)
    pavilion(k, 0, 0, 391, 7, 5.2, 8.2, 0, true, 1)
    k.shell.box(0, 7.88, 391, 15.33, 0.76, 0.8, 0x7f422a, Tile.Planks)
    for (const sign of [-1, 1]) {
      k.gilt.box(sign * 4.71, 7.91, 391, 0.41, 0.86, 0.94, BRONZE, Tile.StonePanel)
      k.trim.beam([sign * 7, 5.8, 391], [sign * 5, 7.84, 391], 0.36, 0.46, 0x704537)
    }
    bronzeSeal(k, 391, 5.12)
    leafLitter(k, -12, 10, 383, 402, 177)
  })
}

// 分层的实景崖壁、楼群和悬空回廊；三维近景给全景山峦提供视差。
function cliffs(area: Areas) {
  for (let n = -1; n < 8; n++) {
    const d = 16 + n * 58
    area(
      '远岫',
      d - 31,
      d + 31,
      (k) => {
        const r = k.rnd
        for (const s of [-1, 1]) {
          if (n >= 4) continue
          for (const far of [false, true]) {
            const x = s * (far ? r(83, 111) : r(51, 74)),
              z = d + r(-20, 20),
              y = far ? r(2, 25) : r(-13, 10)
            const w = r(8.5, 13.3),
              l = r(8.2, 18)
            if (z > 277 && z < 414 && s < 0) continue
            crag(k, x, y, z, w, l, 65, true)
            const v = r()
            if (v > 0.21 && y > -0.7) {
              if (v > 0.59 || !far)
                pavilion(
                  k,
                  x,
                  y - 0.21,
                  z,
                  r(3, 4.2),
                  r(2.4, 3.8),
                  r(3.5, 5.3),
                  r(-0.68, 0.67),
                  false,
                  v > 0.87 ? 3 : 1
                )
              else house(k, x, z, y - 0.42, 9.7, 6.31, 2, r(-0.69, 0.73), false)
            }
            if (y > -0.7) tree(k, x - s * w * 0.62, y - 0.36, z + l * 0.28, r(6, 10.68), v < 0.15, true)
            if (!far && n % 2 === 0 && y > -0.7) {
              const east = x + s * 11,
                front = z + l * 0.65
              crag(k, east, y - 5, front, 8.93, 8.83, 45, true)
              house(k, east, front, y - 5.41, 8.52, 5.57, 2, 0, false)
            }
          }
        }
      },
      true
    )
  }
  area(
    '山外钟阁',
    52,
    125,
    (k) => {
      crag(k, -37, 15, 98, 11, 11, 62, true)
      pavilion(k, -37, 14.46, 98, 5.16, 4.2, 6.65, 0.23, false, 3)
      tree(k, -31.31, 14.7, 97, 10.45, false, true)
      crag(k, 37, 13.74, 76, 10.56, 9.1, 57, true)
      pavilion(k, 37, 13.51, 76, 4.83, 4.11, 7.71, 0.16, false, 2)
    },
    true
  )
  area(
    '悬阁',
    334,
    423,
    (k) => {
      crag(k, 33.41, -7.82, 382, 11, 8, 41, true)
      pavilion(k, 33.41, -7.99, 382, 4.3, 3.8, 6.14, 0.27, false)
      tree(k, 30.47, -7.56, 385, 9.01, false, true)
    },
    true
  )
}

// 砸地时将原有石板沿受力点向外掀起，细裂纹、破口和飞石分别保留不同的时长。
// 所有模型和实例在进入场景时分配完毕，连续重击不会创建新的几何缓冲区。
function stoneImpacts(scene: T.Scene, basalt: T.Texture) {
  const rand = seedStream(7196)
  const rubble = new T.MeshStandardMaterial({
    map: basalt,
    vertexColors: true,
    roughness: 0.78,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  function chip(batch: Batch, center: P, rx: number, rz: number, h: number) {
    const steps = 6
    const x = rand(-0.48, 0.48) * rx,
      d = rand(-0.33, 0.33) * rz
    const slope = rand(-0.58, 0.58),
      skew = rand(-0.7, 0.7)
    const basis: P = [center[0] + x, center[1] - h * 0.84, center[2] + d]
    const shade = tint(0xfff7ea, rand(0.74, 1.63))
    function corner(i: number): P {
      const a = ((i + rand(-0.32, 0.32)) * tau) / steps
      const u = cos(a) * rand(0.65, 1.01),
        v = sin(a) * rand(0.67, 1.1)
      return [center[0] + rx * u, center[1] + h * (0.23 + slope * u + v * skew), center[2] + rz * v]
    }
    const first = corner(0)
    let a = first
    for (let i = 1; i <= steps; i++) {
      const b = i === steps ? first : corner(i)
      const top: P = [center[0] + x * 0.59, center[1] + h * 0.86, center[2] + d * 0.52]
      const heelA = tide(mix(a, basis, 0.29), VERTICAL, -0.13 * h),
        heelB = tide(mix(b, basis, 0.29), VERTICAL, -0.13 * h)
      batch.face(a, b, top, null, shade, 0, [0.315, 0.54, 0.421, 0.63], true, [0.89, 0.9, 1, 1])
      batch.face(b, a, heelA, heelB, shade, 0, [0.351, 0.55, 0.435, 0.644], true, [0.86, 0.73, 0.44, 0.49])
      batch.face(heelB, heelA, basis, null, shade, 0, [0.353, 0.539, 0.431, 0.64], true, [0.61, 0.53, 0.25, 1])
      a = b
    }
  }
  function brokenPaving() {
    const batch = new Batch()
    // 内缘深嵌入地面，斜面随着视角和光源方向产生高光。
    const center: P = [0, 0.023, 0]
    const rim: P[] = Array.from({ length: 13 }, (_, i) => {
      const a = ((i + rand(-0.23, 0.23)) * tau) / 13,
        size = rand(0.23, 0.52)
      return [cos(a) * size, 0.023, sin(a) * size]
    })
    for (let i = 0; i < rim.length; i++) {
      batch.face(center, rim[i], rim[(i + 1) % rim.length], null, 0x646062, 0, [0.06, 0.47, 0.34, 0.78], true)
    }
    chip(batch, [0, 0.01, 0.012], 0.32, 0.36, 0.095)
    for (let i = 0; i < 9; i++) {
      const a = (i * tau) / 9 + rand(-0.17, 0.17),
        len = rand(0.81, 2.44)
      let p: P = [0, 0.024, 0],
        q: P = [0.035, 0.024, 0.021]
      for (let j = 1; j <= 8; j++) {
        const t = j / 8,
          angle = a + rand(-0.19, 0.19) * (1.12 - t * 0.5)
        const width = 0.044 * (1 - t) * rand(0.38, 1.21) + 0.001
        const next: P = [cos(angle) * t * len, 0.024, sin(angle) * t * len]
        const side: P = [-sin(angle), 0, cos(angle)]
        const other = tide(next, side, width),
          bevel = tide(other, side, width * 0.39)
        batch.face(p, next, other, q, 0x29272b, 0, [0.25, 0.21, 0.36, 0.64], true)
        batch.face(q, other, bevel, tide(q, side, width * 0.35), 0xffffdf, 0, [0.25, 0.26, 0.38, 0.68], true)
        if (j === 3 || j === 5) {
          const fork = tide(tide(next, side, rand(0.13, 0.37)), [cos(a), 0, sin(a)], rand(0.12, 0.39))
          batch.face(other, next, fork, null, 0x232026, 0, [0.2, 0.31, 0.33, 0.4], true)
        }
        p = next
        q = other
      }
      const t = rand(0.23, 0.58),
        size = rand(0.11, 0.39)
      chip(batch, [cos(a) * t, 0.013, sin(a) * t], size, size * rand(0.53, 0.97), size * rand(0.32, 0.83))
    }
    for (let i = 0; i < 35; i++) {
      const angle = rand(0, tau),
        t = rand(0.21, 1.55),
        r = rand(0.018, 0.092)
      chip(batch, [cos(angle) * t, 0.015, sin(angle) * t], r, r * rand(0.64, 1.12), r * rand(0.52, 1.14))
    }
    const mesh = batch.finish(rubble)
    mesh.name = '碎石与裂纹'
    mesh.visible = false
    scene.add(mesh)
    return { mesh, age: 0, scale: 1 }
  }
  const scars = Array.from({ length: 10 }, brokenPaving)
  const shard = new Batch()
  chip(shard, [0, 0, 0], 1, 0.82, 0.84)
  const capacity = 128
  const shower = new T.InstancedMesh(shard.finish(rubble).geometry, rubble, capacity)
  shower.instanceMatrix.setUsage(T.DynamicDrawUsage)
  shower.visible = false
  shower.name = '崩开的玄武岩'
  shower.castShadow = shower.receiveShadow = true
  shower.frustumCulled = false
  scene.add(shower)
  const pool = Array.from({ length: capacity }, () => ({
    p: new T.Vector3(),
    v: new T.Vector3(),
    spin: 0,
    age: 0,
    ttl: 0,
    floor: 0,
    r: 0,
  }))
  const scratch = new T.Object3D()
  let slot = 0,
    first = 0
  function impact(at: T.Vector3, force = 1) {
    const d = -at.z
    // 水面、木栈道和悬空的石桥机关没有石质地基。
    if ((d > 169.9 && d < 184.1) || (d > 78 && d < 148 && at.x < 0)) return
    const amount = clamp(force, 0.25, 1.85)
    const next = scars[first++ % scars.length]
    next.age = 0
    next.scale = 0.22 + 0.74 * amount
    next.mesh.position.set(at.x, rand(0, 0.0012), at.z)
    next.mesh.rotation.y = rand(0, tau)
    next.mesh.scale.set(0.67 * next.scale, 0.32, 0.67 * next.scale)
    next.mesh.updateMatrix()
    next.mesh.visible = true
    const count = round(11 + 18 * amount)
    for (let j = 0; j < count; j++) {
      const rock = pool[slot++ % capacity],
        angle = rand(0, tau),
        dist = rand(0.12, 0.84)
      const size = rand(0.013, 0.064) * amount * (j % 8 === 1 ? 1.49 : 1)
      const velocity = rand(0.84, 5.73) * sqrt(amount)
      rock.p.set(at.x + cos(angle) * dist, size * 0.8 + 0.036, at.z + sin(angle) * dist)
      rock.v.set(velocity * cos(angle), rand(2.2, 8.8) * sqrt(amount), velocity * sin(angle))
      rock.r = size
      rock.floor = size * 0.46 + 0.012
      rock.spin = rand(-18, 22)
      rock.age = 0
      rock.ttl = rand(1.46, 3.05)
    }
  }
  function update(dt: number) {
    for (const s of scars) {
      if (!s.mesh.visible) continue
      s.age += dt
      if (s.age > 21) {
        s.mesh.visible = false
        continue
      }
      if (s.age >= 1 && s.age < 20 && s.mesh.scale.x === s.scale) continue
      const fade = clamp(21 - s.age, 0, 1)
      const extent = s.scale * (0.67 + 0.33 * min(1, s.age * 19)) * fade
      const lift = (0.55 + 0.45 * s.scale) * (s.age < 1 ? 1 + 0.56 * sin(29 * s.age) * Math.exp(-8 * s.age) : 1)
      s.mesh.scale.set(extent, lift * fade, extent)
      s.mesh.updateMatrix()
    }
    let count = 0
    for (const rock of pool) {
      if (rock.age >= rock.ttl) continue
      rock.age += dt
      rock.v.y -= dt * 21.6
      rock.p.addScaledVector(rock.v, dt)
      if (rock.p.y < rock.floor) {
        rock.p.y = rock.floor
        rock.v.y = abs(rock.v.y) > 0.81 ? -rock.v.y * 0.26 : 0
        rock.v.x *= 0.55
        rock.v.z *= 0.55
        rock.spin *= 0.53
      }
      scratch.position.copy(rock.p)
      scratch.rotation.set(rock.age * rock.spin, rock.spin * 0.27, rock.age * rock.spin * 0.46)
      const scale = rock.r * clamp((rock.ttl - rock.age) * 2.4, 0, 1)
      scratch.scale.set(
        scale * (0.92 + 0.42 * sin(rock.ttl * 13)),
        scale,
        scale * (1.03 + 0.39 * sin(rock.ttl * 21))
      )
      scratch.updateMatrix()
      shower.setMatrixAt(count++, scratch.matrix)
    }
    shower.count = count
    shower.visible = count > 0
    if (count) shower.instanceMatrix.needsUpdate = true
  }
  function clearImpacts() {
    shower.visible = false
    shower.count = 0
    for (const s of scars) s.mesh.visible = false
    for (const rock of pool) rock.ttl = 0
  }
  return { impact, update, clearImpacts }
}

// 暖灯光晕仅覆盖灯芯附近，远灯逐渐淡出，不抢占战斗预警的金色。
function lightHalos(scene: T.Scene, lights: LightPoint[]) {
  const points = new T.BufferGeometry()
  points.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      lights.flatMap((v) => [v.p[0], v.p[1], -v.p[2]]),
      3
    )
  )
  points.setAttribute(
    'wick',
    new T.Float32BufferAttribute(
      lights.flatMap((v) => [v.power, Number(v.switchable)]),
      2
    )
  )
  const uniforms = { now: { value: 0 }, returned: { value: 0 } }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms,
    vertexShader: `
      attribute vec2 wick;
      uniform float returned;
      uniform float now;
      varying float warmth;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        float flicker=.95+.05*sin(position.x*1.7+position.y+now*2.6);
        warmth=(1.-smoothstep(38.,69.,-p.z))*mix(1.,.17+.87*returned,wick.y)*flicker;
        p.z+=wick.x*.42;
        gl_PointSize=clamp(1470.*wick.x/max(-p.z,.6),0.,295.);
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader: `
      varying float warmth;
      void main(){
        float fall=length(gl_PointCoord-.5);
        float core=pow(max(0.,1.-2.*fall),3.);
        gl_FragColor=vec4(vec3(1.,.61,.19),warmth*core*.47);
      }
    `,
  })
  const glows = new T.Points(points, material)
  glows.name = '暖灯微光'
  glows.renderOrder = 3
  scene.add(glows)
  return (time: number, restored: number) => {
    uniforms.now.value = time
    uniforms.returned.value = restored
  }
}

// 山腰云气会在石柱之间缓慢流动，远近层相向飘移。
function valleyMist(scene: T.Scene, noise: T.Texture, timer: { value: number }, storm: { value: number }) {
  const rnd = seedStream(27184),
    pos: number[] = [],
    coord: number[] = [],
    size: number[] = [],
    indices: number[] = []
  for (let i = 0; i < 154; i++) {
    const x = (i % 2 === 0 ? -1 : 1) * rnd(25, 82),
      y = rnd(-13, 6),
      d = rnd(-78, 470)
    const width = rnd(29, 68),
      height = rnd(6, 16)
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      pos.push(x, y, -d)
      coord.push(a, b)
      size.push(width, height)
    }
    const j = i * 4
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(coord, 2))
  geo.setAttribute('spread', new T.Float32BufferAttribute(size, 2))
  geo.setIndex(indices)
  const veil = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { timer, weather: { value: noise }, storm },
    vertexShader: `
      attribute vec2 spread;
      varying vec2 plume;
      varying vec2 band;
      varying float strength;
      varying vec3 dye;
      uniform float timer;
      uniform float storm;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        plume=uv;
        float t=position.x*.21+position.z*.15;
        strength=smoothstep(16.,38.,-p.z)*(1.-smoothstep(68.,124.,-p.z));
        band=vec2(uv.x*.43+t+.007*timer*sin(t),uv.y*.21-.001*timer);
        dye=mix(vec3(1.,.92,.8),vec3(.86,.91,1.),smoothstep(-.74,.32,p.x/max(1.,-p.z)));
        dye=mix(dye,vec3(.49,.63,.85),storm);
        strength*=1.-storm*.68;
        p.xy+=uv*spread*.5;
        p.x+=sin(t+timer*.035)*3.;
        p.y+=sin(t*1.6+timer*.1)*.9;
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader: `
      uniform sampler2D weather;
      varying vec2 plume;
      varying vec2 band;
      varying float strength;
      varying vec3 dye;
      void main(){
        vec2 n=texture2D(weather,band).rg;
        float f=clamp(1.-dot(plume,plume),0.,1.);
        float alpha=f*f*strength*max(0.,n.r*.91+n.g*.16-.19);
        gl_FragColor=vec4(dye,alpha);
      }
    `,
  })
  const fog = new T.Mesh(geo, veil)
  fog.renderOrder = -3
  fog.name = '万壑云岚'
  scene.add(fog)
  return fog
}
function plaques(scene: T.Scene) {
  const signs: [string, number, number, number, number, number, number, boolean?][] = [
    ['鎮獅門', 0, 7.33, 23.15, 4.72, 1.65, 0],
    ['長安酒肆', 20.42, 3.94, 83.93, 3.91, 0.94, -pi / 2],
    ['青梧茶館', 20.42, 4.04, 110.27, 3.54, 0.95, -pi / 2],
    ['風箏坊', 2.99, 3.45, 119, 3.2, 0.96, pi / 2],
    ['銀杏客棧', 20.42, 4.07, 130.75, 4.38, 1, -pi / 2],
    ['聽風廊', -12, 11.01, 95.6, 3.77, 1.17, 0],
    ['鑄劍坊', 16.44, 5.48, 231, 5.27, 1.81, -pi / 2],
    ['歸鐘樓', 0, 7.86, 384.77, 5.34, 1.58, 0],
  ]
  const w = 640,
    h = 216,
    ctx = canvas2d(w, h * signs.length),
    b = new Batch()
  signs.forEach(([label, x, y, d, W, H, yaw], i) => {
    ctx.save()
    ctx.translate(0, h * i)
    ctx.fillStyle = '#4e2a12'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = i % 2 ? '#45261a' : '#17323b'
    ctx.fillRect(8, 8, w - 16, h - 16)
    ctx.strokeStyle = '#c89e55'
    ctx.lineWidth = 4
    ctx.strokeRect(15, 15, w - 30, h - 30)
    ctx.strokeStyle = '#77674e'
    ctx.lineWidth = 1.5
    ctx.strokeRect(25, 25, w - 50, h - 50)
    ctx.font = 'bold ' + (label.length === 3 ? 146 : 126) + 'px KaiTi, STKaiti, SimSun, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowBlur = 4
    ctx.shadowColor = '#111'
    ctx.shadowOffsetY = 5
    ctx.fillStyle = '#ffdb83'
    ctx.fillText(label, w / 2, h / 2 + 5, w - 80)
    ctx.restore()
    b.at(x, y, d, yaw, () =>
      b.face(
        [-W / 2, -H / 2, 0],
        [W / 2, -H / 2, 0],
        [W / 2, H / 2, 0],
        [-W / 2, H / 2, 0],
        0xffffff,
        0,
        [0, 1 - (i + 1) / signs.length, 1, 1 - i / signs.length],
        true
      )
    )
  })
  const paint = new T.MeshBasicMaterial({ map: asTexture(ctx, 4), vertexColors: true })
  const straighten = { value: 0 }
  paint.onBeforeCompile = (s) => {
    s.uniforms.straighten = straighten
    s.vertexShader =
      'uniform float straighten;attribute vec3 pivot;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float a=pivot.z*(1.-straighten);
      transformed.yz=pivot.xy+mat2(cos(a),sin(a),-sin(a),cos(a))*(position.yz-pivot.xy);
    `
      )
  }
  const tech = b.finish(paint, false),
    mountings: number[] = []
  for (const [, x, h, d] of signs) {
    for (let corner = 0; corner < 4; corner++)
      mountings.push(h, -d, d > 78 && d < 148 && abs(x + 12) > 0.1 ? 0.122 * sin(d * 0.89) : 0)
  }
  tech.geometry.setAttribute('pivot', new T.Float32BufferAttribute(mountings, 3))
  tech.name = '山门与市集匾额'
  scene.add(tech)
  return (value: number) => {
    straighten.value = value
  }
}
function drift(scene: T.Scene) {
  const leaves = new T.BufferGeometry()
  // 将一片银杏折成叶脉起伏的扇面，中央保留裂口和细长叶柄。
  const verts: number[] = [],
    paint: number[] = [],
    index: number[] = []
  const slices = 18
  for (let i = 0; i <= slices; i++) {
    const u = (i / slices) * 2 - 1,
      a = u * 1.04
    const edge = 0.078 - 0.019 * pow(1 - abs(u), 7) + sin(i * 1.524) * 0.003
    for (let row = 0; row < 3; row++) {
      const radius = row === 2 ? edge : row === 1 ? edge * 0.81 : 0.002
      const fold = 0.0072 * sin(i * 2.27) + u * u * 0.008
      verts.push(sin(a) * radius, 0.035 + cos(a) * radius, (radius / 0.078) * fold)
      const vein = i % 2 === 0 ? 0.93 : 1.23
      const shade = row === 2 ? 1.13 : row === 1 ? 1.01 : 0.48
      paint.push(shade * vein, shade * shade * vein, 0.43 + shade * vein)
    }
    if (i < slices)
      for (let j = 0; j < 2; j++) {
        const p = i * 3 + j
        index.push(p, p + 1, p + 4, p, p + 4, p + 3)
      }
  }
  const stem = verts.length / 3
  verts.push(-0.001, 0, 0, 0.001, 0, 0, 0.0017, 0.04, 0, -0.0017, 0.04, 0)
  for (let i = 0; i < 4; i++) paint.push(0.66, 0.37, 0.12)
  index.push(stem, stem + 1, stem + 2, stem, stem + 2, stem + 3)
  leaves.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  leaves.setAttribute('color', new T.Float32BufferAttribute(paint, 3))
  leaves.setIndex(index)
  const ambient = 148,
    capacity = 72
  const gold = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true })
  gold.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      // 贴近镜头的叶片缩小，闪避绕身时不会突然遮住对手。
      transformed*=smoothstep(.55,1.94,length(instanceMatrix[3].xyz-cameraPosition));
    `
    )
  }
  const cloud = new T.InstancedMesh(leaves, gold, ambient + capacity)
  cloud.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const r = seedStream(223),
    fallers = Array.from({ length: ambient }, () => ({
      x: r(-20, 20),
      y: r(0, 13),
      d: r(0, 46),
      speed: r(0.59, 1.51),
      scale: r(0.61, 1.38),
    }))
  for (let i = 0; i < cloud.count; i++) {
    cloud.setColorAt(i, rgb(i % 5 === 1 ? 0xffdf72 : i % 3 === 0 ? 0xeb8f25 : 0xffbf38))
  }
  // 每次重击卷起少量近地银杏叶，受风的叶片会横向翻转，随后缓慢落下。
  const burst = Array.from({ length: capacity }, () => ({
    origin: new T.Vector3(),
    angle: 0,
    size: 0,
    rate: 0,
    force: 0,
    age: 0,
    life: 0,
  }))
  let next = 0
  function gust(origin: T.Vector3, force: number) {
    const f = clamp(force, 0.31, 1.77)
    for (let i = 0; i < round(9 + 6 * f); i++) {
      const leaf = burst[next++ % capacity]
      leaf.origin.copy(origin)
      leaf.origin.y = 0
      leaf.angle = r(0, tau)
      leaf.size = r(0.59, 1.09)
      leaf.rate = r(0.65, 1.36)
      leaf.life = r(0.94, 2.24)
      leaf.age = 0
      leaf.force = f
    }
  }
  function reset() {
    for (const leaf of burst) leaf.life = 0
  }
  const scratch = new T.Object3D()
  cloud.frustumCulled = false
  scene.add(cloud)
  cloud.name = '银杏微风'
  function update(time: number, player: T.Vector3, dt: number, rich: boolean) {
    const D = -player.z,
      background = rich ? fallers.length : 68
    for (let i = 0; i < background; i++) {
      const f = fallers[i],
        t = time * f.speed
      const z = f.d + 46 * floor((D - f.d + 23) / 46)
      const x = f.x + 2.9 * sin(0.7 * t + i) + 1.6 * cos(i + t * 0.3)
      const y = (f.y + 13 - (t % 13)) % 13
      scratch.position.set(x, y + player.y - 0.2, -z + sin(t * 1.9 + i) * 0.86)
      scratch.rotation.set(t * 1.4, t * 1.08, i + sin(t * 2 + i))
      scratch.scale.setScalar(max(0, min(1, y * 2, (23 - abs(z - D)) * 0.23)) * f.scale)
      scratch.updateMatrix()
      cloud.setMatrixAt(i, scratch.matrix)
    }
    let count = background
    for (const b of burst) {
      if (b.age >= b.life) continue
      b.age += dt
      const t = b.age,
        p = min(1, t / b.life),
        u = b.angle + t * (1.48 + 0.09 * b.rate)
      const radius = (0.29 + 3.72 * (1 - Math.exp(-t * 3.3))) * b.rate * b.force
      scratch.position.set(
        b.origin.x + cos(u) * radius,
        0.036 + (1 - p) * (1 - Math.exp(-6 * t)) * b.rate * b.force * 1.79,
        b.origin.z + sin(u) * radius
      )
      scratch.rotation.set(u + t * 8.4, t * 9.34 + b.angle, t * 6.53)
      scratch.scale.setScalar(b.size * min(1, (1 - p) * 5))
      scratch.updateMatrix()
      cloud.setMatrixAt(count++, scratch.matrix)
    }
    cloud.count = count
    cloud.instanceMatrix.needsUpdate = true
  }
  return { update, gust, reset }
}

export function createCity(scene: T.Scene) {
  const horizon = new T.TextureLoader().load(skyUrl)
  horizon.colorSpace = T.SRGBColorSpace
  horizon.userData.vista = new T.TextureLoader().load(northUrl)
  horizon.userData.vista.colorSpace = T.SRGBColorSpace
  const light = atmosphere(scene, horizon)
  const noise = weatherMap(),
    timer = { value: 0 }
  const city = installDistricts(scene, horizon, noise)
  cityStreets(city.area)
  fountain(city.area)
  forgeDistrict(city.area)
  towerDistrict(city.area)
  cliffs(city.area)
  const banners = plaques(scene)
  const marketFlags = streamers(scene, timer)
  const traces = crossingTraces(scene)
  const water = mirroredWater(scene, horizon, noise, timer)
  const gutter = marketWater(scene, noise, timer, horizon)
  const sparks = forgeSparks(scene, timer)
  const halo = city.sealDistricts()
  const veil = valleyMist(scene, noise, timer, light.storm)
  const motes = drift(scene)
  const blows = stoneImpacts(scene, city.basalt)
  function update(dt: number, time: number, player: T.Vector3, ending: boolean, rich = true, waterShot = false) {
    timer.value = time
    light.update(dt, player, ending)
    city.update(dt, player, ending, rich)
    water(player, rich, waterShot)
    halo(time, light.clear.value)
    gutter(player)
    sparks(player)
    marketFlags(player)
    banners(light.clear.value)
    traces(player, light.clear.value)
    veil.visible = rich
    motes.update(time, player, dt, rich)
    blows.update(dt)
  }
  update(0, 0, new T.Vector3(), false)
  function impact(at: T.Vector3, force = 1) {
    blows.impact(at, force)
    if (-at.z > 324 && -at.z < 362) motes.gust(at, force)
  }
  function clearImpacts() {
    blows.clearImpacts()
    motes.reset()
  }
  return { update, cameraLimit: city.cameraLimit, sun: light.sunlight, impact, clearImpacts }
}
