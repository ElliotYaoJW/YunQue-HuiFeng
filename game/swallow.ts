/**
 * 空楼闻钟 · 归燕
 * 彩绘纸面、竹胎和提线各自成形，使用相同的局部坐标。桥上和归城沿用同一只纸鸢。
 */
import * as T from 'three'
import { P, V, clamp, PI } from './core'
import { grain } from './finish'
import type { Journey } from './journey'

type Knot = [number, number, number]
const { sin, cos, abs, min, max } = Math
const tau = 2 * PI
function ease(x: number) {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}
const blend = (a: number, b: number, t: number) => a + (b - a) * t
function rig(parent: T.Object3D, name: string) {
  const o = new T.Group()
  o.name = name
  parent.add(o)
  return o
}
function solid<M extends T.Material>(root: T.Object3D, name: string, shape: T.BufferGeometry, mat: M) {
  const mesh = new T.Mesh(shape, mat)
  mesh.name = name
  root.add(mesh)
  return mesh
}

// 一面弧背、两翼和一对分叉燕尾由整张纸裁出。轮廓和画稿按毫米制排样。
const halfOutline = [
  [0, 757],
  [102, 744],
  [205, 694],
  [248, 610],
  [252, 489],
  [224, 377],
  [330, 394],
  [584, 478],
  [858, 531],
  [1078, 526],
  [1211, 476],
  [1278, 375],
  [1268, 265],
  [1207, 151],
  [1118, 72],
  [1001, 28],
  [813, -4],
  [602, -16],
  [427, -41],
  [303, -103],
  [256, -171],
  [276, -251],
  [401, -329],
  [533, -429],
  [628, -574],
  [666, -759],
  [638, -920],
  [572, -880],
  [438, -831],
  [287, -736],
  [169, -611],
  [69, -476],
  [0, -432],
]
function perimeter() {
  const curve = new T.CatmullRomCurve3(
    [
      ...halfOutline.map(([x, y]) => new V(x, y, 0)),
      ...halfOutline
        .slice(1, -1)
        .reverse()
        .map(([x, y]) => new V(-x, y, 0)),
    ],
    true
  )
  return curve
    .getPoints((halfOutline.length - 1) * 8)
    .slice(0, -1)
    .map((p) => new T.Vector2(p.x, p.y))
}

function handPaint(border: T.Vector2[]) {
  const c = document.createElement('canvas')
  c.width = 1536
  c.height = 1024
  const a = c.getContext('2d')!
  const ink = '#122e36',
    blue = '#11596a',
    jade = '#258c8b',
    pine = '#0e484f',
    black = '#171e28'
  const silk = '#fff0bc',
    snow = '#fff8e3',
    gold = '#f8bf59',
    orange = '#f68028',
    carmine = '#9b2016',
    red = '#dc3822'
  const paint = (d: string, fill: string, line = '', width = 5) => {
    const p = new Path2D(d)
    if (fill) {
      a.fillStyle = fill
      a.fill(p)
    }
    if (line) {
      a.lineWidth = width
      a.strokeStyle = line
      a.stroke(p)
    }
  }
  const pen = (d: string, color: string, width = 5) => paint(d, '', color, width)
  function bean(x: number, y: number, rx: number, ry: number, color: string, angle = 0) {
    a.fillStyle = color
    a.beginPath()
    a.ellipse(x, y, rx, ry, angle, 0, tau)
    a.fill()
  }
  function twice(draw: () => void) {
    a.save()
    draw()
    a.scale(-1, 1)
    draw()
    a.restore()
  }
  function rosette(x: number, y: number, r: number, count: number, fill: string, bright: string) {
    a.save()
    a.translate(x, y)
    for (let i = 0; i < count; i++) {
      a.rotate(tau / count)
      bean(0, r * 0.52, r * 0.309, r * 0.51, bright)
      bean(0, r * 0.51, r * 0.231, r * 0.418, fill)
      bean(0, r * 0.414, r * 0.036, r * 0.274, bright)
      bean(0, r * 0.68, r * 0.055, r * 0.055, gold)
    }
    bean(0, 0, r * 0.241, r * 0.241, ink)
    bean(0, 0, r * 0.183, r * 0.183, gold)
    a.restore()
  }
  a.setTransform(0.568, 0, 0, -0.568, 768, 463)
  a.lineCap = 'round'
  a.lineJoin = 'round'
  const sheet = new Path2D()
  border.forEach((p, i) => (i ? sheet.lineTo(p.x, p.y) : sheet.moveTo(p.x, p.y)))
  sheet.closePath()
  a.fillStyle = black
  a.fillRect(-1400, -1050, 2800, 2000)
  a.clip(sheet)
  const wash = a.createLinearGradient(-600, -913, 140, 651)
  wash.addColorStop(0, pine)
  wash.addColorStop(0.39, blue)
  wash.addColorStop(0.72, ink)
  wash.addColorStop(1, black)
  a.fillStyle = wash
  a.fill(sheet)
  twice(() => {
    // 飞羽。朱红外翎托住石青长羽，羽眼落在花心外侧。
    paint(
      'M117 283 C468 379 974 665 1226 427 C1284 344 1231 204 1146 153 Q1059 76 929 79 C768 84 656 127 591 101 L242 -64Z',
      red,
      black,
      22
    )
    paint('M184 296 Q835 651 1162 456 C1064 490 959 423 893 356 C791 248 566 168 265 111Z', orange)
    paint('M209 327 C574 435 865 573 1121 473 Q890 508 790 363 Q579 219 312 214Z', silk, ink, 8)
    pen('M350 382 Q746 531 977 482', gold, 10)
    pen('M309 362 Q820 557 954 464 Q834 480 777 419', red, 8)
    paint('M244 301 Q683 478 808 417 Q643 239 533 187 L289 23Z', jade, black, 9)
    paint(
      'M201 179 Q400 210 736 358 C896 434 996 479 1193 403 C978 339 901 149 690 92 Q565 51 253 0Z',
      pine,
      gold,
      8
    )
    paint(
      'M332 83 C660 94 718 222 913 328 C958 350 1088 400 1198 398 C956 293 870 98 738 91 Q559 55 332 83Z',
      jade,
      ink,
      9
    )
    paint('M419 100 Q827 153 1043 378 C889 340 782 99 565 94 Q483 83 419 100Z', silk)
    paint('M463 36 C720 97 1033 108 1216 400 C1140 134 1022 41 820 43 Q620 26 463 36Z', silk, ink, 11)
    pen('M713 61 Q1041 72 1178 314', orange, 12)
    paint('M447 13 C709 71 984 44 1173 268 C999 0 722 19 447 13Z', ink)
    paint('M264 256 Q605 497 906 416 C787 376 737 300 653 228 Q516 96 210 38Z', blue, ink, 9)
    paint('M235 218 C456 371 623 430 818 399 Q614 384 533 237 Q417 67 235 64Z', jade, gold, 7)
    paint('M238 239 C435 350 536 371 641 379 C491 337 575 144 215 87Z', silk, ink, 9)
    paint('M231 216 Q379 369 536 332 Q468 309 440 205 Q412 128 239 100Z', carmine)
    // 用两道回云和一朵海棠压住翼根。
    paint(
      'M407 134 C600 138 663 264 600 311 C544 353 509 273 569 258 C552 287 602 284 587 251 C562 195 464 230 518 310 Q547 351 676 337 Q638 169 407 134Z',
      silk,
      ink,
      8
    )
    paint('M641 243 Q757 400 967 424 Q846 404 842 329 C792 240 674 198 641 243Z', gold, ink, 8)
    paint('M678 253 Q733 357 865 389 C800 360 800 290 734 278 Q761 304 754 315 C744 323 689 256 678 253Z', red)
    rosette(351, 224, 105, 6, red, silk)
    // 翼梢的凤眼延续银杏色，远景也保留清楚的黑白结构。
    paint('M859 165 Q981 452 1186 424 Q1159 237 859 165Z', ink, gold, 11)
    paint('M916 197 Q1009 378 1134 381 Q1086 243 916 197Z', red, silk, 8)
    bean(1056, 314, 58, 44, orange, 0.75)
    bean(1057, 315, 41, 34, black, 0.65)
    bean(1070, 327, 14, 13, snow)
    for (let j = 0; j < 11; j++)
      bean(728 + j * 29, 116 + j * j * 0.95, 10 - j * 0.24, 6 + j * 0.2, gold, j * 0.056)
    for (let j = 0; j < 11; j++) bean(528 + j * 32, 441 + 39 * sin(j * 0.265), 5.1, 5.1, ink)
    // 双剪燕尾。
    paint('M17 -140 Q574 -269 626 -842 Q376 -803 148 -455 Q68 -328 17 -140Z', red, gold, 11)
    paint('M102 -270 C402 -353 528 -437 580 -756 Q379 -696 102 -270Z', orange)
    paint(
      'M113 -303 Q414 -392 557 -656 Q387 -594 320 -496 C453 -553 366 -380 297 -435 Q321 -414 328 -455 Q330 -488 285 -477 Q251 -466 113 -303Z',
      silk,
      ink,
      9
    )
    paint('M18 -243 C216 -451 329 -621 589 -785 Q337 -753 96 -405Z', silk, ink, 9)
    paint('M157 -425 Q311 -591 495 -739 Q303 -640 157 -425Z', jade)
    paint('M179 -490 Q338 -713 546 -790 Q330 -764 179 -490Z', blue)
    rosette(463, -594, 81, 5, red, silk)
    pen('M483 -478 Q560 -538 586 -718 M202 -537 Q269 -683 456 -767', gold, 6)
    for (let j = 0; j < 6; j++) bean(247 + j * 44, -431 - 62 * j, 7, 12, ink, 0.58)
  })
  // 胸前团花用暖白纸底包住朱砂，收一枚小金铃。
  bean(0, 28, 304, 421, black)
  bean(0, 29, 290, 412, gold)
  bean(0, 28, 282, 398, red)
  bean(0, 25, 251, 333, ink)
  bean(0, 38, 234, 307, silk)
  twice(() => {
    pen('M13 -249 C110 -212 242 -18 175 128 Q154 185 90 190', orange, 9)
    paint(
      'M0 -240 C130 -161 165 -32 100 4 Q68 18 52 -7 Q48 -27 67 -27 C90 -20 94 -52 70 -61 C40 -73 13 -54 19 -7 Q30 58 119 55 Q136 56 150 30 C196 -60 111 -186 0 -240Z',
      jade,
      ink,
      6
    )
    paint('M0 89 C112 76 223 144 183 221 Q94 248 0 215Z', red, ink, 8)
    for (let j = 0; j < 6; j++) bean(51 + j * 24, 121 + j * 8, 8, 5, gold, 0.28)
    pen('M5 -313 Q135 -259 179 -171', gold, 6)
  })
  rosette(0, 35, 98, 8, red, orange)
  bean(0, 36, 22, 22, silk)
  // 燕额、眼眶和尖喙。目光偏向正中，避免背面逆光时像纸鸢妖。
  bean(0, 515, 244, 241, black)
  bean(0, 531, 235, 202, gold)
  bean(0, 520, 228, 200, ink)
  bean(0, 417, 228, 165, red)
  bean(0, 407, 202, 139, carmine)
  bean(0, 381, 168, 106, red)
  twice(() => {
    paint('M0 671 Q152 742 209 593 Q233 496 170 409 Q81 339 15 402Z', silk, black, 7)
    paint('M0 525 Q131 589 205 656 Q119 743 0 702Z', blue)
    paint('M11 510 C52 637 158 672 223 625 Q151 641 83 570 Q24 511 11 510Z', ink)
    paint('M11 612 Q75 691 199 670 Q103 726 11 683Z', jade)
    pen('M7 651 Q75 704 143 687', gold, 6)
    bean(114, 532, 93, 97, black, 0.63)
    bean(114, 532, 84, 87, snow, 0.63)
    bean(94, 519, 62, 66, pine, 0.61)
    bean(91, 514, 51, 55, black)
    bean(75, 538, 14, 14, snow)
    bean(114, 493, 6, 6, gold)
    paint('M30 398 Q160 431 237 491 Q205 365 76 355Z', black)
    pen('M71 394 Q181 416 203 452', gold, 8)
    bean(150, 376, 18, 8, snow, 0.5)
  })
  paint('M0 714 Q67 619 0 525 Q-67 619 0 714Z', red, gold, 8)
  paint('M0 475 L85 423 L0 345 L-85 423Z', gold, black, 9)
  paint('M0 350 L81 425 L0 409 L-81 425Z', orange)
  pen('M-80 424 L0 410 L80 424', black, 5)
  pen('M-74 309 Q0 285 74 309', gold, 9)
  for (const [w, color] of [
    [54, black],
    [40, gold],
    [29, black],
    [14, carmine],
  ] as const) {
    a.lineWidth = w
    a.strokeStyle = color
    a.stroke(sheet)
  }
  // 刷毛纸纹为印色增加轻微套色与竹浆杂质，不在运行中访问外部资源。
  a.resetTransform()
  let seed = 8143
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 19700; i++) {
    const x = rnd() * c.width,
      y = rnd() * c.height,
      k = 1 + 12 * rnd()
    a.strokeStyle = rnd() > 0.5 ? '#fff3cf22' : '#210c071a'
    a.lineWidth = 0.34 + rnd() * 0.72
    a.beginPath()
    a.moveTo(x, y)
    a.lineTo(x + k, y + rnd() * 3.8 - 1.9)
    a.stroke()
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// 将多边形按最长边逐次等分，共用边中点。纸面弯折时不会在翼尖留下裂口。
function cutPaper(border: T.Vector2[]) {
  const vertices = border.map((p) => p.clone().multiplyScalar(0.001))
  const faces: T.Vector2[] = vertices.slice()
  const cache = new Map<number, number>()
  const triangles: number[] = []
  function split(i: number, j: number, k: number) {
    const ab = vertices[i].distanceToSquared(vertices[j])
    const bc = vertices[j].distanceToSquared(vertices[k])
    const ca = vertices[k].distanceToSquared(vertices[i])
    if (max(ab, bc, ca) < 0.0103) {
      triangles.push(i, j, k)
      return
    }
    if (bc > ab && bc >= ca) [i, j, k] = [j, k, i]
    else if (ca > ab && ca > bc) [i, j, k] = [k, i, j]
    const key = min(i, j) * 65536 + max(i, j)
    let mid = cache.get(key)
    if (mid === undefined) {
      mid = vertices.push(vertices[i].clone().lerp(vertices[j], 0.5)) - 1
      cache.set(key, mid)
    }
    split(i, mid, k)
    split(mid, j, k)
  }
  for (const [i, j, k] of T.ShapeUtils.triangulateShape(faces, [])) split(i, j, k)
  const p: number[] = [],
    uv: number[] = []
  for (const { x, y } of vertices) {
    p.push(x, y, 0)
    uv.push(0.5 + (x * 568) / 1536, 1 - (463 - y * 568) / 1024)
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(triangles)
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return geo
}

// 竹条、包线和提线合在一张网格中，红线和铜珠只靠顶点色区分。
const tan = 0xe7b96b,
  reed = 0x9a582a,
  rust = 0xb32d1d,
  black = 0x292826,
  brass = 0xffc355,
  silk = 0xffdd9b
class Laths {
  p: number[] = []
  c: number[] = []
  ix: number[] = []
  bamboo(path: Knot[], r: number, tint: number, n = 6, tip = r) {
    const start = this.p.length / 3,
      col = new T.Color(tint)
    const tangent = new V(),
      side = new V(0, 0, 1),
      axis = new V()
    const nodes = path.map((pt) => new V(...pt))
    for (let i = 0; i < nodes.length; i++) {
      tangent.subVectors(nodes[min(i + 1, nodes.length - 1)], nodes[max(0, i - 1)]).normalize()
      if (abs(tangent.dot(side)) > 0.985) side.set(0, 1, 0)
      side.addScaledVector(tangent, -tangent.dot(side)).normalize()
      axis.crossVectors(tangent, side)
      const width = blend(r, tip, i / (path.length - 1))
      for (let j = 0; j < n; j++) {
        const step = (tau * j) / n
        const a = nodes[i]
          .clone()
          .addScaledVector(side, cos(step) * width)
          .addScaledVector(axis, sin(step) * width)
        this.p.push(a.x, a.y, a.z)
        const b = j % 3 === 0 ? 0.83 : 1
        this.c.push(col.r * b, col.g * b, col.b * b)
        if (i) {
          const u = start + (i - 1) * n + j,
            v = start + (i - 1) * n + ((j + 1) % n)
          this.ix.push(u, v, v + n, u, v + n, u + n)
        }
      }
    }
    const end = start + n * (nodes.length - 1)
    for (let j = 1; j < n - 1; j++) this.ix.push(start, start + j + 1, start + j, end, end + j, end + j + 1)
  }
  ring(cx: number, cy: number, d: number, r: number, width: number, color: number, steps = 15, ry = r) {
    const path: Knot[] = []
    for (let j = 0; j <= steps; j++)
      path.push([cx + cos((tau * j) / steps) * r, cy + sin((tau * j) / steps) * ry, d])
    this.bamboo(path, width, color, 5)
  }
  finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    g.setIndex(this.ix)
    g.computeVertexNormals()
    return g
  }
}
function makeFrame() {
  const b = new Laths()
  b.bamboo(
    [
      [0, -0.427, -0.008],
      [0, -0.14, -0.012],
      [0, 0.184, -0.022],
      [0, 0.407, -0.011],
      [0, 0.731, -0.014],
    ],
    0.018,
    tan,
    8,
    0.011
  )
  for (const y of [-0.347, -0.158, 0.018, 0.294, 0.371, 0.684]) {
    for (const i of [-1, 0, 1])
      b.bamboo(
        [
          [0, y + i * 0.012 - 0.005, -0.014],
          [0, y + i * 0.012 + 0.005, -0.014],
        ],
        0.024,
        i ? rust : brass,
        8
      )
  }
  for (const s of [-1, 1]) {
    const at = (x: number, y: number, z = -0.022): Knot => [s * x, y, z]
    b.bamboo(
      [
        at(0, 0.372),
        at(0.284, 0.367),
        at(0.501, 0.424),
        at(0.718, 0.481),
        at(0.947, 0.502),
        at(1.112, 0.48),
        at(1.211, 0.429),
        at(1.258, 0.338),
      ],
      0.016,
      tan,
      7,
      0.01
    )
    b.bamboo(
      [
        at(0.02, -0.123),
        at(0.307, -0.053),
        at(0.561, 0.014),
        at(0.888, 0.047),
        at(1.091, 0.114),
        at(1.196, 0.216),
        at(1.255, 0.343),
      ],
      0.012,
      reed,
      6,
      0.008
    )
    b.bamboo(
      [at(0, 0.275), at(0.305, 0.302), at(0.641, 0.312), at(0.929, 0.333), at(1.245, 0.345)],
      0.012,
      tan,
      6,
      0.008
    )
    b.bamboo(
      [
        at(0.012, -0.179),
        at(0.276, -0.293),
        at(0.446, -0.411),
        at(0.578, -0.58),
        at(0.637, -0.783),
        at(0.62, -0.877),
      ],
      0.011,
      tan,
      6,
      0.007
    )
    b.bamboo([at(0.027, -0.366), at(0.216, -0.605), at(0.385, -0.744), at(0.622, -0.878)], 0.01, reed, 6, 0.007)
    b.bamboo([at(0.163, 0.349), at(0.218, 0.54), at(0.183, 0.651), at(0.094, 0.705), at(0, 0.723)], 0.009, tan)
    for (const [x, y] of [
      [0.275, 0.314],
      [0.679, 0.318],
      [0.991, 0.339],
      [1.2, 0.342],
      [0.558, 0.015],
      [0.308, -0.304],
      [0.59, -0.797],
    ]) {
      for (let i = -1; i <= 1; i++)
        b.bamboo([at(x + i * 0.009 - 0.004, y), at(x + i * 0.009 + 0.004, y)], 0.016, i ? rust : brass)
    }
    for (const [x, y] of [
      [0.622, -0.868],
      [1.198, 0.179],
      [0.288, 0.305],
    ]) {
      b.ring(x * s, y, 0.008, 0.025, 0.008, rust, 10)
      b.ring(x * s, y, 0.017, 0.018, 0.006, brass, 10)
    }
    b.bamboo([at(0.282, 0.306, 0.011), at(0.159, 0.217, 0.154), [0, 0.064, 0.314]], 0.0045, silk, 5)
  }
  b.bamboo(
    [
      [0, -0.32, 0.01],
      [0, -0.126, 0.169],
      [0, 0.064, 0.314],
    ],
    0.0047,
    silk,
    5
  )
  b.ring(0, 0.061, 0.315, 0.031, 0.01, brass)
  b.ring(0, 0.028, 0.317, 0.026, 0.007, rust)
  b.bamboo(
    [
      [0, 0.042, 0.317],
      [0, -0.009, 0.318],
    ],
    0.014,
    tan,
    7,
    0.024
  )
  return b.finish()
}
function snare() {
  const r = new Laths()
  for (const s of [-1, 1]) {
    r.bamboo(
      [
        [s * 0.873, 0.473, 0.01],
        [s * 0.733, 0.402, 0.035],
        [s * 0.45, 0.233, 0.085],
        [0, 0.03, 0.161],
        [-s * 0.223, -0.131, 0.04],
        [-s * 0.371, -0.347, 0.01],
      ],
      0.014,
      rust
    )
    r.bamboo(
      [
        [s * 0.872, 0.473, -0.018],
        [s * 0.662, 0.286, -0.053],
        [s * 0.466, -0.002, -0.03],
      ],
      0.009,
      rust
    )
    r.bamboo(
      [
        [s * 0.807, 0.48, 0.013],
        [s * 0.445, 0.266, 0.08],
        [s * 0.026, 0.072, 0.166],
      ],
      0.005,
      brass,
      5
    )
    r.bamboo(
      [
        [s * 0.674, 0.494, 0.008],
        [s * 0.774, 0.242, 0.063],
        [s * 0.982, 0.038, 0.019],
      ],
      0.012,
      rust
    )
    r.ring(0.052 * s, 0.047, 0.188, 0.056, 0.013, rust, 14, 0.038)
    r.bamboo(
      [
        [0, 0.058, 0.183],
        [0, 0.062, 0.314],
      ],
      0.012,
      rust
    )
    for (let j = -1; j <= 1; j++)
      r.bamboo(
        [
          [s * 0.008, 0.027, 0.329],
          [s * (0.068 + j * 0.013), -0.082, 0.377],
          [s * (0.086 + j * 0.016), -0.173, 0.353],
        ],
        0.009,
        rust,
        5,
        0.004
      )
  }
  r.ring(0, 0.051, 0.331, 0.038, 0.013, brass)
  return r.finish()
}

// 横担受风呈拱形，沿竹骨分出纸褶。绑缚、竹胎和纸面遵循同一变形函数。
function deform(x: number, y: number, gust: number, tip: number) {
  const w = abs(x),
    edge = max(0, w - 0.19),
    u = clamp((0.344 - y) * 4)
  const belly = 0.071 - 0.079 * y * y - 0.011 * x * x
  const fold = (0.38 + 0.62 * u) * sin(18.3 * y - 1.89 * w) * edge * 0.015
  return (
    belly - (0.196 + 0.093 * gust) * edge * edge + fold + 0.077 * tip * edge * y - 0.096 * max(0, -y - 0.13) * w
  )
}
function buildBird(carrier: T.Group) {
  const border = perimeter(),
    map = handPaint(border)
  const paperMaterial = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    map,
    roughness: 0.84,
    emissive: 0xfff3d8,
    emissiveMap: map,
    emissiveIntensity: 0.47,
    bumpMap: grain('cloth'),
    bumpScale: 0.016,
  })
  paperMaterial.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      // 背面的染料有一层暖白纸浆，白区和金边的透光强于石青与墨线。
      vec3 colorant=texture2D(map,vMapUv).rgb;
      float dyed=dot(colorant,vec3(.44,.45,.11));
      outgoingLight+=colorant*dyed*.032;
      if(!gl_FrontFacing){
        vec3 backing=vec3(1.,.77,.44);
        outgoingLight=outgoingLight*.715+backing*(.07+.176*dyed);
      }
      #include <opaque_fragment>`
    )
  }
  const bambooMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.64 })
  const cordMaterial = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.58,
    emissive: 0x8e1603,
    emissiveIntensity: 0.5,
  })
  const paper = solid(carrier, '彩绘燕面', cutPaper(border), paperMaterial)
  const frame = solid(carrier, '弯竹与提线', makeFrame(), bambooMaterial)
  const trap = solid(carrier, '灯妖缠线', snare(), cordMaterial)
  const layers = [paper, frame, trap].map((mesh) => {
    const g = mesh.geometry
    const p = g.getAttribute('position') as T.BufferAttribute
    p.setUsage(T.DynamicDrawUsage)
    const initial = Float32Array.from(p.array)
    g.boundingSphere = new T.Sphere(new V(), 1.53)
    mesh.castShadow = true
    mesh.receiveShadow = false
    return { mesh, g, p, initial }
  })
  return (gust: number, tip: number, bind: number, glow: number) => {
    trap.visible = bind > 0.001
    cordMaterial.emissiveIntensity = 0.52 + glow * 0.71
    paperMaterial.emissiveIntensity = 0.44 + glow * 0.26
    for (const { mesh, g, p, initial } of layers) {
      if (!mesh.visible) continue
      const shrink = mesh === trap ? bind : 1
      for (let i = 0; i < p.count; i++) {
        const x = initial[i * 3] * shrink,
          y = initial[i * 3 + 1] * shrink + 0.055 * (1 - shrink)
        const z = deform(x, y, gust, tip) + initial[i * 3 + 2] * shrink + 0.334 * (1 - shrink)
        p.setXYZ(i, x, y, z)
      }
      p.needsUpdate = true
      if (mesh === paper) g.computeVertexNormals()
    }
  }
}

// 四条独立绸带以燕尾和翼尖为固定端。每段保留上帧速度，再以长度约束校正，
// 因此起飞的瞬间会先拖后甩，短暂停顿时则自然垂下。
function flyingSilk(root: T.Group, carrier: T.Group) {
  const index: number[] = [],
    colors: number[] = []
  const m = 16,
    columns = [-1, -0.74, 0, 0.74, 1],
    w = columns.length
  const strips = [-1, 1].flatMap((s) =>
    [false, true].map((tail) => {
      const count = tail ? m : m - 4
      const length = tail ? (s > 0 ? 1.03 : 0.921) : 0.537
      const pin = new V((tail ? 0.622 : 1.198) * s, tail ? -0.868 : 0.179, 0)
      const offset = colors.length / 3
      const edge = new T.Color(tail ? 0xffbf55 : 0xffe295),
        core = new T.Color(tail ? 0xe82a12 : 0x169598)
      const segments = Array.from({ length: count + 1 }, (_, i) => {
        const u = i / count
        for (let k = 0; k < w; k++) {
          const j = offset + i * w + k
          const tone = !k || k === w - 1 || i === count - 2 || i === 1 ? edge : core
          const shade = (1 - 0.27 * u) * (k === 2 ? 1.17 : 1)
          colors.push(tone.r * shade, tone.g * shade, tone.b * shade)
          if (i && k) index.push(j - w - 1, j - w, j, j - w - 1, j, j - 1)
        }
        return { q: new V(), prev: new V() }
      })
      return { s, tail, count, length, offset, pin, segments }
    })
  )
  const g = new T.BufferGeometry()
  const p = new T.BufferAttribute(new Float32Array(colors.length), 3).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position', p)
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(index)
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.56,
    emissive: 0x56200a,
    emissiveIntensity: 0.32,
  })
  const fabric = solid(root, '绦带', g, material)
  fabric.frustumCulled = false
  const at = new V(),
    dir = new V(),
    wide = new V(),
    last = new V(),
    raw = new V(),
    up = new V(),
    normal = new V()
  return (time: number, dt: number, gust: number, tip: number, reset: boolean) => {
    const passes = max(1, Math.ceil(dt * 90))
    const h = min(0.019, dt / passes)
    for (const { s, tail, count, length, offset, pin, segments } of strips) {
      const section = length / count
      const rotation = sin(time * 1.81 + s) * 0.34 + 0.11 * s
      at.copy(pin)
      at.z = deform(pin.x, pin.y, gust, tip) + 0.011
      at.applyMatrix4(carrier.matrixWorld)
      const first = segments[0].q
      if (reset || at.distanceToSquared(first) > 1.52) {
        for (let j = 0; j <= count; j++) {
          const u = j / count
          const { q, prev } = segments[j]
          q.copy(at)
          q.x += length * (0.36 * s * u + 0.085 * sin(10 * u + time) * u)
          q.y -= length * u * 0.845
          q.z -= length * (0.298 * u + 0.069 * sin(u * 7 + time) * u)
          prev.copy(q)
        }
      }
      last.copy(first)
      for (let n = 1; n <= passes; n++) {
        first.lerpVectors(last, at, n / passes)
        if (h <= 0) continue
        for (let i = 1; i <= count; i++) {
          const { q, prev } = segments[i],
            u = i / count,
            t = time - (passes - n) * h
          dir.subVectors(q, prev).multiplyScalar(Math.exp(-h * (3.9 + u * 1.4)))
          prev.copy(q)
          q.add(dir)
          const flick = sin(7.4 * t - u * 6.5 + s * 0.87)
          q.x += h * h * (4.51 * s + 6.96 * sin(t * 2.7 - u * 3.04) + 4.19 * flick)
          q.y += h * h * (-9.12 + u * 2.4 * sin(5.19 * t + s * 1.5 - u * 4.3))
          q.z += h * h * (-5.12 - gust * 3.17 + 3.37 * flick)
        }
        for (let pass = 0; pass < 5; pass++)
          for (let i = count; i >= 1; i--) {
            const a = segments[i - 1].q,
              b = segments[i].q
            dir.subVectors(b, a)
            const factor = 1 - section / max(0.000001, dir.length())
            if (i !== 1) a.addScaledVector(dir, 0.5 * factor)
            b.addScaledVector(dir, i === 1 ? -factor : -0.5 * factor)
          }
        for (let i = 1; i <= count; i++) {
          const a = segments[i - 1].q,
            b = segments[i].q
          dir.subVectors(b, a).setLength(section)
          b.copy(a).add(dir)
        }
      }
      for (let i = 0; i <= count; i++) {
        const u = i / count
        const a = segments[i].q
        dir.subVectors(segments[min(i + 1, count)].q, segments[max(i - 1, 0)].q).normalize()
        const angle = rotation + u * 1.36 * s + 0.82 * sin(time * 4.28 - u * 6.2)
        up.set(cos(angle), 0, sin(angle))
        wide.copy(up).addScaledVector(dir, -up.dot(dir)).normalize()
        normal.crossVectors(dir, wide)
        const radius = (tail ? 0.046 : 0.033) * (0.72 + 0.33 * sin(u * 2.02))
        for (let j = 0; j < w; j++) {
          const c = columns[j]
          raw
            .copy(a)
            .addScaledVector(wide, c * radius)
            .addScaledVector(normal, (1 - c * c) * 0.008)
          if (i === count) raw.addScaledVector(dir, -(1 - abs(c)) * 0.066)
          p.setXYZ(offset + i * w + j, raw.x, raw.y, raw.z)
        }
      }
    }
    p.needsUpdate = true
    g.computeVertexNormals()
  }
}

function spool(root: T.Group) {
  const b = new Laths()
  b.bamboo(
    [
      [-0.11, 0, 0],
      [0.1, 0, 0],
    ],
    0.01,
    reed,
    7
  )
  for (const i of [-1, 1]) {
    b.bamboo(
      [
        [0.057 * i, 0, 0],
        [0.069 * i, 0, 0],
      ],
      0.042,
      tan,
      14,
      0.046
    )
    b.bamboo(
      [
        [0.068 * i, 0, 0],
        [0.072 * i, 0, 0],
      ],
      0.038,
      black,
      14,
      0.036
    )
  }
  b.bamboo(
    [
      [-0.058, 0, 0],
      [0.058, 0, 0],
    ],
    0.025,
    rust,
    10
  )
  for (let i = 0; i < 6; i++) {
    const x = i * 0.012 - 0.028
    b.bamboo(
      [
        [x, 0, 0],
        [x + 0.004, 0, 0],
      ],
      0.026,
      brass,
      9
    )
  }
  return solid(root, '线拐', b.finish(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.67 }))
}

// 线的端点在世界空间计算。归城时线拐随孩子的肘骨转动，不依赖预估的跑动轨迹。
function flyingCord(root: T.Group, carrier: T.Group) {
  const index: number[] = [],
    colors: number[] = []
  const m = 34,
    n = 6
  for (let i = 0; i <= m; i++)
    for (let j = 0; j < n; j++) {
      const u = i * n + j,
        v = i * n + ((j + 1) % n)
      if (i < m) index.push(u, v, u + n, u + n, v, v + n)
      const col = new T.Color(j === 1 ? 0xff7750 : j === 4 ? 0xb22212 : 0xd32c16)
      colors.push(col.r, col.g, col.b)
    }
  const g = new T.BufferGeometry()
  const p = new T.BufferAttribute(new Float32Array(colors.length), 3).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position', p)
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(index)
  const mesh = solid(
    root,
    '赤色提线',
    g,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.57,
      emissive: 0xc3220b,
      emissiveIntensity: 0.45,
      side: T.DoubleSide,
    })
  )
  mesh.frustumCulled = false
  const wheel = spool(root),
    anchor = P(4.51, 23.5, 2.996)
  const held = new V(),
    hitch = new V(),
    point = new V(),
    start = new V(),
    end = new V()
  const up = new V(),
    wide = new V(),
    direction = new V(),
    q = new V()
  const points = Array.from({ length: m + 1 }, () => new V())
  let hand: T.Object3D | undefined
  let prior: Journey | undefined
  return (state: Journey, time: number, dt: number, gust: number, tip: number, release: number, home: boolean) => {
    const knots = deform(0, 0.052, gust, tip)
    start.set(0, 0.052, knots + 0.319).applyMatrix4(carrier.matrixWorld)
    if (home && !hand)
      hand = root.parent?.getObjectByName('人间烟火')?.getObjectByName('child')?.getObjectByName('肘1')
    wheel.visible = home && !!hand
    mesh.visible = home ? !!hand : release < 0.685
    if (!mesh.visible) return start
    if (home && hand) {
      hand.localToWorld(end.set(0.012, -0.334, 0))
      hand.getWorldQuaternion(wheel.quaternion)
      wheel.position.copy(end)
      end.add(hitch.set(0.045, 0.028, 0).applyQuaternion(wheel.quaternion))
    } else {
      const e = state.enemies.find((a) => a.kind === 'lantern')
      held.copy(anchor)
      if (e) {
        const y = e.height + 2.064 + sin(time * 2.733 + e.idx * 0.687) * 0.13
        held.copy(e.pos)
        held.y += y
      }
      if (prior !== state || dt > 0.22) end.copy(held)
      else if (release < 0) end.lerp(held, 1 - Math.exp(-max(0, dt) * 16))
      prior = state
    }
    const slack = min(1.3, start.distanceTo(end) * 0.14) * (home ? 1 : 0.82)
    const loose = home ? 0 : ease((release - 0.045) / 0.635)
    const radius = (home ? 0.0074 : 0.016) * (1 - loose)
    mesh.material.emissiveIntensity = home ? 0.23 : 0.36 + 0.16 * sin(time * 6.2) + 1.31 * loose
    for (let i = 0; i <= m; i++) {
      const u = i / m,
        t = u * (1 - loose),
        arc = 4 * t * (1 - t)
      point.lerpVectors(start, end, t)
      point.y -= arc * slack + loose * u * 0.716
      point.x += arc * 0.154 * sin(3 * time + t * 3.2) + loose * 0.208 * sin(u * 10 + time * 7) * u
      point.z += arc * 0.088 * sin(2.1 * time + t * 4.2)
      points[i].copy(point)
    }
    up.set(1, 0, 0)
    for (let i = 0; i <= m; i++) {
      direction.subVectors(points[min(i + 1, m)], points[max(i - 1, 0)]).normalize()
      if (abs(direction.dot(up)) > 0.976) up.set(0, 0, 1)
      up.addScaledVector(direction, -up.dot(direction)).normalize()
      wide.crossVectors(direction, up)
      for (let j = 0; j < n; j++) {
        const theta = (tau * j) / n + i * 0.18
        q.copy(points[i])
          .addScaledVector(up, cos(theta) * radius)
          .addScaledVector(wide, sin(theta) * radius)
        p.setXYZ(i * n + j, q.x, q.y, q.z)
      }
    }
    p.needsUpdate = true
    g.computeVertexNormals()
    return start
  }
}

// 赤绳松脱，金色纤维借风离开绳结。纸鸢本身贯穿始终，不切换模型。
function loosen(root: T.Group) {
  const n = 26
  const shape = new T.OctahedronGeometry(1)
  const flakes = new T.InstancedMesh(shape, new T.MeshBasicMaterial({ color: 0xffffff }), n)
  flakes.name = '绳结飞絮'
  flakes.frustumCulled = false
  const carrier = new T.Object3D()
  for (let i = 0; i < n; i++)
    flakes.setColorAt(i, new T.Color(i % 4 ? 0xffc54c : 0xe23713).multiplyScalar(i % 4 ? 2.18 : 1))
  root.add(flakes)
  const c = document.createElement('canvas')
  c.width = c.height = 96
  const a = c.getContext('2d')!
  const pulse = a.createRadialGradient(48, 48, 1, 48, 48, 47)
  pulse.addColorStop(0, '#fffad9')
  pulse.addColorStop(0.115, '#fff1c1')
  pulse.addColorStop(0.21, '#ffbd647a')
  pulse.addColorStop(0.53, '#fe552d36')
  pulse.addColorStop(1, '#ff3d0f00')
  a.fillStyle = pulse
  a.fillRect(0, 0, 96, 96)
  const glow = new T.Sprite(
    new T.SpriteMaterial({ map: new T.CanvasTexture(c), depthWrite: false, blending: T.AdditiveBlending })
  )
  glow.name = '灯火'
  root.add(glow)
  const spark = new V()
  let ready = false
  return (time: number, age: number, at: V, home: boolean) => {
    glow.visible = !home && age < 0.49
    flakes.visible = !home && age >= 0 && age < 1.65
    if (glow.visible) {
      const snap = age < 0 ? 0 : sin(PI * ease(age / 0.48))
      glow.position.copy(at)
      glow.scale.setScalar(0.514 + 0.065 * sin(time * 7.17) + 0.94 * snap)
      glow.material.opacity = (0.67 + 0.13 * sin(time * 4.6) + 0.6 * snap) * (1 - ease((age - 0.36) / 0.13))
    }
    if (home || age < 0) {
      ready = false
      return
    }
    if (!flakes.visible) return
    if (!ready) {
      spark.copy(at)
      ready = true
    }
    for (let i = 0; i < n; i++) {
      const t = clamp((age - 0.019 * (i % 4)) / (1.1 + 0.09 * (i % 7))),
        angle = i * 2.4
      const r = (0.47 + 0.29 * (i % 5)) * (1 - (1 - t) ** 3)
      const s = (i % 4 ? 0.022 : 0.044) * sin(t * PI) ** 0.58
      carrier.position.copy(spark)
      carrier.position.x += r * cos(angle) - t * t * 0.8
      carrier.position.z += r * 0.87 * sin(angle) - 2.87 * t * t
      carrier.position.y += t * (1.56 + 0.46 * (i % 9)) - 2.97 * t * t + 0.1 * sin(16 * t + i)
      carrier.rotation.set(angle + t * 8, t * 10 + angle * 0.7, 2.47 * i + t * 6.37)
      carrier.scale.set(s * 0.71, s * 1.4, s * 0.198)
      carrier.updateMatrix()
      flakes.setMatrixAt(i, carrier.matrix)
    }
    flakes.instanceMatrix.needsUpdate = true
  }
}

// 飞越门洞时保留挑檐和匾额的净空，越过城楼后再顺着上升气流离开。
const releaseLength = 5.86
const path = new T.CatmullRomCurve3(
  [
    P(2.11, 20.18, 3.11),
    P(1.76, 22.87, 2.92),
    P(0.43, 27.37, 3.23),
    P(-1.29, 31.79, 3.61),
    P(-1.54, 36.28, 3.53),
    P(0.45, 40.76, 4.12),
    P(2.27, 45.02, 5.44),
    P(2.73, 49.83, 7.91),
    P(0.18, 54.51, 13.46),
    P(-4.23, 60.24, 21.23),
  ],
  false,
  'catmullrom',
  0.54
)
function glide(g: Journey, home: boolean, age: number, target: T.Group) {
  const t = g.scene?.id === 'bridge' ? 4.26 + g.scene.age : g.time
  const w = sin(t * 1.72),
    sway = sin(t * 3.9 + 0.67)
  const t0 = t - max(0, age)
  const lift = age < 0 ? 0 : ease((age - 0.06) / 0.58)
  const wobble = cos(t * 1.24 + 0.57)
  let pitch = 0.186 + 0.081 * w,
    yaw = -0.109 + 0.236 * wobble,
    roll = -0.134 + 0.14 * sway - 0.092 * w
  if (home) {
    const finale = g.scene?.id === 'return'
    const u = finale ? g.scene!.u : 0
    const x = -0.451 + 0.458 * sin(0.71 * t) + 0.091 * sway
    const d = (finale ? 58.42 : 56.38) + 1.14 * cos(0.47 * t) + 0.22 * w
    const y = finale ? 3.16 - 0.481 * ease(u) : 3.53
    target.position.set(x, y + 0.178 * wobble + 0.045 * sway, -d)
    pitch = 0.24 + 0.11 * w
    yaw = 0.158 + 0.394 * wobble
    roll = 0.206 * sin(t * 1.6) + 0.066 * sway
  } else if (age < 0) {
    const stage = g.scene?.id === 'bridge' ? g.scene.age : 0
    const shot = ease((stage - 3.26) / 3.97)
    const rise = ease((stage - 2.17) / 2.24)
    target.position.set(
      2.13 + 0.243 * w + 0.939 * shot,
      3.1 + 0.165 * wobble + 0.064 * sway + 0.931 * rise + 0.951 * shot,
      -20.19 - 0.228 * wobble - 1.11 * shot
    )
    yaw -= shot * 0.116
    roll += 0.184 * shot
    pitch -= 0.111 * rise
  } else {
    const u = clamp((age - 0.087) / (releaseLength - 0.087))
    const release = sin(PI * ease(age / 0.337))
    path.getPoint(u, target.position)
    target.position.x += (0.02 + 0.243 * sin(t0 * 1.72)) * (1 - lift)
    target.position.z += (-0.01 - 0.228 * cos(t0 * 1.24 + 0.57)) * (1 - lift)
    target.position.y +=
      (-0.01 + 0.165 * cos(t0 * 1.24 + 0.57) + 0.064 * sin(t0 * 3.9 + 0.67)) * (1 - lift) - 0.128 * release
    pitch += 0.182 * release + 0.268 * lift
    yaw += 0.247 * sin(age * 2.4) * lift
    roll += 0.416 * release - 0.378 * lift * cos(age * 2.21)
  }
  target.rotation.set(pitch, yaw, roll, 'YXZ')
  target.scale.setScalar(0.869)
  target.updateMatrixWorld()
  return lift
}

export function mountSwallow(scene: T.Scene): (g: Journey, dt: number) => void {
  const root = rig(scene, '归燕'),
    carrier = rig(root, '沙燕纸鸢')
  const bird = buildBird(carrier),
    ribbons = flyingSilk(root, carrier),
    cord = flyingCord(root, carrier),
    burst = loosen(root)
  let last: Journey | undefined,
    clock = 0
  root.visible = false
  return (g: Journey, dt: number) => {
    const home = g.s === 8 && g.d > 20 && g.d < 94
    const free = g.s === 1 && g.f.kite && g.kiteAge < releaseLength
    root.visible = home || g.s === 0 || !!free
    if (!root.visible) {
      last = undefined
      return
    }
    const t = g.time,
      age = free ? g.kiteAge : -1
    const reset = last !== g || dt > 0.15 || t < clock || t > clock + 0.25
    const delta = reset ? 1 / 60 : clamp(t - clock, 0, 0.08)
    last = g
    clock = t
    const gust = 0.67 * sin(t * 2.8) + 0.24 * sin(t * 6.71 + 0.57)
    const tip = cos(t * 4.9 + 0.81)
    const lift = glide(g, home, age, carrier)
    const bound = home ? 0 : 1 - ease((age - 0.037) / 0.255)
    bird(gust, tip, bound, home ? 0 : bound + 0.115 * lift)
    ribbons(t, delta, gust, tip, reset)
    const knot = cord(g, t, delta, gust, tip, age, home)
    burst(t, age, knot, home)
  }
}
