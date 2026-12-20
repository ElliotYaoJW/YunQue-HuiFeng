import * as T from 'three'
import { Forge, build, beastMaterial, dye, loopAt } from './beast'
import { group } from './craft'
import type { Enemy } from './core'

// 机关、灯笼、纸鸢统一采用分关节合批，着色参数与鸣钟台的守兽共用。
type P = ReturnType<typeof dye>
type XYZ = [number, number, number]
type Spline = [number, number, number, number, number?, number?]
const { cos, sin, PI, min, max, abs, sqrt } = Math
const TAU = PI * 2
const V = T.Vector3
const saturate = (n: number) => min(1, max(0, n))
const step = (l: number, r: number, t: number) => {
  const x = saturate((t - l) / (r - l))
  return x * x * (3 - 2 * x)
}
const bell = (l: number, p: number, r: number, t: number) => step(l, p, t) * (1 - step(p, r, t))
const pair = [-1, 1]
const dark = dye(0x242129, 0.39, 0.53),
  gap = dye(0x120f14, 0.09, 0.76),
  steel = dye(0x393943, 0.44, 0.461),
  blue = dye(0x314858, 0.428, 0.49),
  teal = dye(0x325b5d, 0.43, 0.48)
const brass = dye(0xc28c52, 0.522, 0.366),
  gold = dye(0xe6bf84, 0.493, 0.33),
  bronze = dye(0x85543a, 0.53, 0.445),
  copper = dye(0xab6843, 0.512, 0.4),
  blackGold = dye(0x593e35, 0.519, 0.43)
const red = dye(0x8d1c21, 0.024, 0.659),
  silk = dye(0xbf3726, 0.049, 0.552),
  braid = dye(0x5d2427, 0.064, 0.641),
  flame = dye(0xfb6716, 0.08, 0.39, 0.91, 2),
  ember = dye(0xffb642, 0.072, 0.31, 3.39, 2)
const jade = dye(0x46b6a4, 0.18, 0.27, 0.31)
const ivory = dye(0xe4cda7, 0.08, 0.61, 0.049),
  vermilion = dye(0xac3023, 0.15, 0.54, 0.022),
  ink = dye(0x222b39, 0.34, 0.507)
const shine = dye(0xd6a565, 0.39, 0.381, 0.127),
  amber = dye(0xff9624, 0.071, 0.32, 1.61, 1)
const cinnabar = dye(0x612525, 0.376, 0.436),
  peacock = dye(0x234444, 0.431, 0.46)
const paper = dye(0xfff4e9, 0.022, 0.713, 0.103),
  lampSilk = dye(0xfffcf6, 0.013, 0.646, 0.737, 2)
const heated = dye(0xbd6f35, 0.467, 0.423, 0.025, 3),
  sealFire = dye(0xf68822, 0.194, 0.316, 0.134, 3)
const axisX: XYZ = [1, 0, 0],
  axisY: XYZ = [0, 1, 0],
  axisZ: XYZ = [0, 0, 1]
const dn = new V(0, -1, 0)
const attach = (parent: T.Object3D, mat: T.Material, name: string, draw: (f: Forge) => void, key = name) =>
  build(parent, mat, name, false, draw, 'workshop/' + key)

// 灯罩和纸鸢共用一份工笔纹样。将朱砂和金线先绘在平面上，再依照每根竹骨
// 的曲面坐标折到立体网格上。纸张随关节运动时不会出现世界投影造成的滑动。
let inkMap: T.CanvasTexture
function illustration() {
  if (inkMap) return inkMap
  const page = document.createElement('canvas')
  page.width = 1152
  page.height = 768
  const c = page.getContext('2d')!
  c.scale(0.75, 0.75)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  const line = (path: string, color: string, w = 5, fill?: string) => {
    const p = new Path2D(path)
    if (fill) {
      c.fillStyle = fill
      c.fill(p)
    }
    c.lineWidth = w
    c.strokeStyle = color
    c.stroke(p)
  }
  const circle = (x: number, y: number, r: number, color: string, w: number, fill?: string) => {
    c.beginPath()
    c.arc(x, y, r, 0, TAU)
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    c.strokeStyle = color
    c.lineWidth = w
    c.stroke()
  }
  const wash = (x: number, y: number, w: number, h: number, stops: [number, string][], vertical = true) => {
    const g = c.createLinearGradient(x, y, x + (vertical ? 0 : w), y + (vertical ? h : 0))
    for (const [t, color] of stops) g.addColorStop(t, color)
    c.fillStyle = g
    c.fillRect(x, y, w, h)
  }
  const gild = '#eec37d',
    pale = '#ffe5a8',
    ox = '#39211f',
    wine = '#821e1d',
    deep = '#172a37'
  const cloud = (x: number, y: number, k: number, dir: number, col: string, inset: string) => {
    c.save()
    c.translate(x, y)
    c.scale(k * dir, k)
    line(
      'M0 0C52 -7 69 -38 112 -36C128 -85 203 -124 237 -69C276 -82 334 -48 305 -4C271 29 228 -9 254 -30C274 -43 282 -22 270 -18M22 10C108 -3 144 3 173 -41C202 -91 253 -42 218 -28C200 -21 201 -34 208 -37',
      col,
      11
    )
    line('M63 13Q150 20 198 0T307 6M126 -33Q143 -64 179 -70', inset, 4)
    c.restore()
  }
  // 八面灯，每一面都以一朵卷瓣宝相花、一对反卷火纹收口。
  c.save()
  c.beginPath()
  c.rect(0, 0, 512, 1024)
  c.clip()
  wash(0, 0, 512, 1024, [
    [0, '#4b0e12'],
    [0.14, '#ae2117'],
    [0.34, '#d8421b'],
    [0.48, '#ff8926'],
    [0.59, '#f86220'],
    [0.8, '#ad1e18'],
    [1, '#4a1217'],
  ])
  wash(
    0,
    0,
    512,
    1024,
    [
      [0, '#370913db'],
      [0.11, '#9008024b'],
      [0.46, '#ffd14c56'],
      [0.9, '#750a0736'],
      [1, '#2a090fe0'],
    ],
    false
  )
  for (let y = 18; y < 1024; y += 32) {
    c.fillStyle = '#51172d51'
    c.fillRect(0, y, 512, 3.6)
    c.fillStyle = '#ffcd7957'
    c.fillRect(0, y + 4, 512, 1.9)
  }
  for (const d of pair) {
    c.save()
    c.translate(256, 512)
    c.scale(d, 1)
    line(
      'M210 -470L210 -277C210 -225 169 -233 179 -191C193 -158 214 -190 197 -199M209 -165L209 179Q147 204 182 247Q213 271 211 318L211 447',
      gild,
      4.6
    )
    line(
      'M4 -423Q15 -321 104 -310Q196 -297 113 -241Q75 -222 104 -200C144 -161 172 -250 132 -229Q122 -220 138 -217M0 -209C42 -276 89 -263 60 -332M9 289Q32 199 116 224Q158 238 140 278Q122 298 117 274Q128 264 129 272M120 229C147 195 112 152 84 186',
      gild,
      9
    )
    line(
      'M-1 420C122 306 19 215 98 166C208 79 101 55 145 14Q181 -19 169 -52M13 -301Q159 -169 95 -132Q70 -120 59 -130M32 176Q64 181 73 143',
      wine,
      10
    )
    line('M5 409C140 304 -5 291 108 175Q144 134 136 105M20 207Q77 180 82 133', pale, 4.5)
    c.restore()
  }
  c.save()
  c.translate(256, 512)
  c.scale(0.98, 1.18)
  for (let i = 0; i < 8; i++) {
    c.rotate(PI / 4)
    line('M0 0C-22 -44 -74 -73 -36 -110Q-7 -134 0 -163Q9 -132 33 -111C64 -78 26 -39 0 0Z', gild, 7, '#a42a19')
    line('M0 -134Q-49 -76 0 -57Q51 -79 0 -134Z', pale, 4, '#e97125')
    circle(0, -91, 8, pale, 4, pale)
  }
  circle(0, 0, 55, pale, 7, wine)
  circle(0, 0, 38, gild, 6)
  circle(0, 0, 17, pale, 8, '#ffd583')
  c.restore()
  c.restore()
  // 绢翼的前缘是青黛底描金云气，后缘退为白地。每扇风羽都有独立笔锋。
  c.save()
  c.translate(512, 0)
  c.beginPath()
  c.rect(0, 0, 1024, 1024)
  c.clip()
  wash(0, 0, 1024, 1024, [
    [0, '#62342a'],
    [0.13, '#18363b'],
    [0.39, '#415c54'],
    [0.51, '#a84323'],
    [0.62, '#dbc294'],
    [0.73, '#ffefcc'],
    [1, '#a79274'],
  ])
  for (let y = 23; y < 501; y += 39) {
    for (let x = -50 + (y % 2) * 34; x < 1112; x += 68) {
      c.beginPath()
      c.arc(x, y, 39, 0, PI)
      c.strokeStyle = '#af95664f'
      c.lineWidth = 2.2
      c.stroke()
    }
  }
  const curve = 'M-10 198Q127 176 267 262C476 397 543 360 731 237Q897 132 1041 170'
  for (const [col, w] of [
    [ox, 101],
    [gild, 91],
    [wine, 81],
    ['#b83b26', 56],
    [gild, 8],
  ] as const)
    line(curve, col, w)
  cloud(116, 159, 1.09, 1, gild, ox)
  cloud(815, 146, 1.12, -1, gild, ox)
  line('M-5 352C142 363 234 326 409 452C605 587 757 288 1032 337L1043 1057L-12 1061Z', gild, 14, deep)
  for (let i = 0; i < 9; i++) {
    c.save()
    c.translate(64 + 112 * i, 0)
    const h = 344 + 104 * Math.exp(-(((i - 3.54) / 2.1) ** 2))
    c.translate(0, h)
    c.scale(1, (1041 - h) / 600)
    line(
      'M0 2Q-103 151 -78 372Q-55 529 0 638Q42 517 61 338Q92 148 0 2Z',
      gild,
      4.7,
      i === 2 || i === 6 ? '#a6311b' : '#ebd8af'
    )
    line(
      'M-7 45Q-54 182 -42 313Q-29 403 -12 508Q-26 315 6 211L12 337Q59 129 -7 45Z',
      gild,
      3,
      i === 2 || i === 6 ? wine : '#b49062'
    )
    line('M-68 261Q-50 340 1 369Q39 331 57 244Q62 436 4 619L-9 636Q-62 438 -68 261', gild, 6, deep)
    line(
      'M0 334C-43 302 -43 261 0 218C39 259 44 296 0 334ZM-5 381Q-53 443 0 489Q54 440 -5 381Z',
      gild,
      4.2,
      i === 2 || i === 6 ? pale : '#c55123'
    )
    line('M0 109Q17 268 -5 404L0 562', pale, 3.6)
    for (let j = 0; j < 5; j++) {
      const y = 89 + 25 * j
      line(
        'M-2 ' +
          (y + 46) +
          'Q-35 ' +
          (y + 23) +
          ' -44 ' +
          (y - 2) +
          ' M4 ' +
          (y + 46) +
          'Q29 ' +
          (y + 38) +
          ' 39 ' +
          (y + 4),
        gild,
        2.5
      )
    }
    line('M-1 237Q-32 270 0 304Q27 264 -1 237Z', ox, 3.8, i === 2 || i === 6 ? wine : pale)
    line('M-37 366Q-43 418 -22 475M34 358Q39 422 18 473', gild, 3.4)
    c.restore()
  }
  line('M0 343C144 359 226 336 403 462C605 591 739 311 1038 335', gild, 6)
  cloud(53, 328, 0.74, 1, pale, deep)
  cloud(963, 306, 0.67, -1, pale, deep)
  c.restore()
  // 轻微干刷，不引入每帧绘制和每个敌人各自一份纹理。
  let seed = 9757
  const random = () => {
    seed = Math.imul(16807, seed) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < 17473; i++) {
    c.fillStyle = i % 2 ? '#ffc89032' : '#27140b33'
    const x = random() * 1536,
      y = random() * 1024
    c.fillRect(
      x,
      y,
      x > 512 ? 0.37 + random() * 1.9 : random() * 10 + 0.3,
      x > 512 ? random() * 8 + 0.3 : 0.37 + random() * 1.9
    )
  }
  inkMap = new T.CanvasTexture(page)
  inkMap.colorSpace = T.SRGBColorSpace
  inkMap.flipY = false
  inkMap.anisotropy = 4
  return inkMap
}
function paintedMaterial() {
  const result = beastMaterial(),
    mat = result.mat
  const original = mat.onBeforeCompile
  mat.onBeforeCompile = (shader, renderer) => {
    original.call(mat, shader, renderer)
    shader.uniforms.inkMap = { value: illustration() }
    shader.fragmentShader =
      'uniform sampler2D inkMap;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
       if(vCut.z<-.5) diffuseColor.rgb*=texture2D(inkMap,vCut.xy).rgb;`
      )
  }
  mat.customProgramCacheKey = () => 'opponents.silk.v1'
  return result
}
function mapPoint(f: Forge, u: number, v: number, kind = 7) {
  const k = f.cut.length
  f.cut[k - 3] = u
  f.cut[k - 2] = v
  f.cut[k - 1] = kind
}
function brocade(f: Forge, profile: number[][], p: P, n = 36, repeats = 2, lower = 744, upper = 571) {
  f.strip(
    profile.length,
    n + 1,
    (i, j) => {
      const [y, x, z, v = 1, dx = 0, dz = 0] = profile[i]
      const a = (TAU * j) / n
      f.pt(dx + x * sin(a), y, dz + z * cos(a), p, v)
      mapPoint(f, (repeats * j) / n + 0.001, (lower + ((upper - lower) * i) / (profile.length - 1) - 300) / 1700)
    },
    false
  )
}
// 沿曲管局部坐标压出流云花筋，不改变曲面的顶点数或批次。
function chase(f: Forge, path: Spline[], p: P, n: number, steps: number, axis: XYZ = axisX, urn = false) {
  const start = f.cut.length
  f.pipe(path, p, n, steps, axis)
  for (let i = start; i < f.cut.length; i += 3) {
    const u = f.cut[i],
      v = f.cut[i + 1]
    f.cut[i] = v * (urn ? 0.396 : 0.33) + 0.668
    f.cut[i + 1] = ((urn ? 585 : 1649) + u * (urn ? 164 : 213) - 300) / 1700
    f.cut[i + 2] = 7
  }
}
function recoil(e: Enemy) {
  // 游戏先停在被击帧，随后计时恢复。以战斗时标为准，避免停帧时拖饰仍在晃动。
  const t = e.timed,
    hit = e.state === 'hit',
    age = saturate(1 - e.flash / 0.13)
  const force = hit
    ? 0.374 * (1 - step(0, 0.147, t)) + bell(0.018, 0.182, 0.56, t) - 0.274 * bell(0.389, 0.592, 0.94, t)
    : e.flash > 0
      ? (0.33 + sin(4.126 * age)) * Math.exp(-1.62 * age) * (1 - step(0.71, 1, age))
      : 0
  if (e.knock && e.knock.lengthSq() > 0.00001) {
    const side = (e.knock.x * cos(e.yaw) - e.knock.z * sin(e.yaw)) / e.knock.length()
    if (abs(side) > 0.08) return (side < 0 ? -1 : 1) * force
  }
  return ((e.armor + e.idx + e.count) & 1 ? -1 : 1) * force
}

// 轮廓放样用于厚甲和覆片，压筋与铆钉在同一个关节批次里。
function shell(f: Forge, profile: number[][], p: P, n = 16) {
  f.strip(profile.length, n, (i, _j, a) => {
    const [y, x, z, v = 1, dx = 0, dz = 0] = profile[i]
    f.pt(dx + x * sin(a), y, dz + z * cos(a), p, v * (0.903 + 0.097 * cos((n / 2) * a)))
  })
}
function ringXY(f: Forge, p: P, x: number, y: number, z: number, r: number, w: number, n = 20) {
  // 闭合两侧共用同一截面，避免折线首尾切向不同，铜环上出现豁口。
  f.strip(6, n, (i, _j, a) => {
    const b = (i * TAU) / 5 + 0.31,
      k = r + w * cos(b)
    f.pt(x + k * cos(a), y + k * sin(a), z + w * sin(b), p, 0.939 + 0.061 * sin(a))
  })
}
function line(f: Forge, p: P, w: number, coords: XYZ[], steps = 1, n = 5) {
  f.pipe(
    coords.map(([x, y, z]) => [x, y, z, w]),
    p,
    n,
    steps
  )
}
function gear(f: Forge, x: number, y: number, z: number, r: number, teeth: number, p: P, back = false) {
  const n = teeth * 4
  const d = back ? -1 : 1
  const profile = [
    [0.46, -0.012],
    [0.5, 0.052],
    [0.9, 0.092],
    [1, 0.051],
    [1, -0.096],
    [0.5, -0.12],
    [0.46, -0.012],
  ]
  f.strip(
    profile.length,
    n,
    (i, j, a) => {
      const [s, h] = profile[i],
        k = s * r * (i >= 2 && i <= 4 && j % 4 < 2 ? 1 : 0.859)
      f.pt(x + k * cos(a), y + k * sin(a), z + r * h * d, p, i === 3 ? 1.16 : i === 4 ? 0.63 : 0.91)
    },
    true,
    back
  )
  ringXY(f, brass, x, y, z + r * 0.091 * d, r * 0.64, r * 0.044, teeth * 2)
}
function rivets(f: Forge, x: number, y: number, z: number, r: number, n: number, size: number, p: P) {
  for (let i = 0; i < n; i++)
    f.ell([x + sin((TAU * i) / n) * r, y + cos((TAU * i) / n) * r, z], [size, size, 0.78 * size], p, 6, 4)
}
function boss(f: Forge, d: number, x: number, y: number, z: number, r: number) {
  loopAt(f, [x, y, z], r, 0.166 * r, bronze, axisX)
  f.ell([x + d * 0.036, y, z], [r * 0.29, r * 0.726, r * 0.726], dark, 8, 5)
  f.ell([x + d * 0.073, y, z], [r * 0.22, r * 0.431, r * 0.431], gold, 8, 5)
}
function pendant(f: Forge, at: XYZ, len: number, tint = red) {
  const [x, y, z] = at
  f.ell([x, y, z], [0.041, 0.054, 0.038], brass, 8, 5)
  f.ring(y - 0.043, x, z, 0.029, 0.008, gold, 9, 4)
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6,
      s = 0.035 * sin(a),
      c = 0.035 * cos(a)
    f.pipe(
      [
        [x + s * 0.51, y - 0.041, z + c * 0.519, 0.012],
        [x + s * 0.727, y - len * 0.51, z + c * 0.729, 0.013],
        [x + s * 0.991, y - len * 0.918, z + c, 0.016],
        [x + s * 1.118, y - len + 0.018 * sin(5 * a), z + c + 0.011, 0.004],
      ],
      i % 2 ? tint : silk,
      5
    )
  }
}
function breast(f: Forge) {
  shell(
    f,
    [
      [-0.199, 0.289, 0.221],
      [0.034, 0.385, 0.318],
      [0.25, 0.459, 0.33],
      [0.69, 0.597, 0.442],
      [0.934, 0.602, 0.371],
      [1.035, 0.296, 0.236],
    ],
    steel
  )
  // 横向镶边的明光甲，下缘成内收的弧形。
  for (let j = 0; j < 4; j++) {
    const y = j * 0.112,
      x = 0.441 + 0.052 * j,
      z = 0.368 + 0.042 * j
    const rows = [
      [y, x - 0.015, z - 0.015, 0.56],
      [y + 0.037, x, z],
      [y + 0.12, x + 0.015, z + 0.018],
      [y + 0.166, x + 0.013, z + 0.02, 0.48],
    ]
    if (j === 1) brocade(f, rows, blue, 24, 2, 1803, 1642)
    else shell(f, rows, j === 0 ? blackGold : blue, 24)
    shell(
      f,
      [
        [y + 0.012, x, z, 1.12],
        [y + 0.033, x + 0.013, z + 0.011],
        [y + 0.043, x + 0.009, z + 0.01],
      ],
      brass
    )
  }
  shell(
    f,
    [
      [0.426, 0.573, 0.463, 0.57],
      [0.526, 0.679, 0.494, 0.87],
      [0.759, 0.708, 0.487],
      [0.884, 0.664, 0.456],
      [0.951, 0.583, 0.36],
      [1.019, 0.316, 0.287],
    ],
    steel,
    20
  )
  shell(
    f,
    [
      [0.491, 0.657, 0.495],
      [0.519, 0.687, 0.506],
      [0.55, 0.699, 0.504],
    ],
    bronze
  )
  for (const d of pair) {
    chase(
      f,
      [
        [d * 0.269, 0.402, -0.333, 0.148, 0.073],
        [d * 0.478, 0.53, -0.41, 0.137, 0.071],
        [d * 0.596, 0.698, -0.342, 0.121, 0.071],
        [d * 0.553, 0.876, -0.257, 0.096, 0.065],
        [d * 0.386, 0.966, -0.158, 0.044, 0.032],
      ],
      blue,
      12,
      3
    )
    line(
      f,
      bronze,
      0.014,
      [
        [d * 0.37, 0.43, -0.465],
        [d * 0.615, 0.604, -0.409],
        [d * 0.662, 0.814, -0.29],
        [d * 0.494, 0.962, -0.204],
      ],
      2
    )
    line(
      f,
      brass,
      0.023,
      [
        [d * 0.11, 0.391, -0.482],
        [d * 0.371, 0.445, -0.451],
        [d * 0.547, 0.556, -0.433],
        [d * 0.664, 0.769, -0.292],
        [d * 0.614, 0.849, -0.271],
      ],
      2,
      6
    )
    line(
      f,
      bronze,
      0.041,
      [
        [d * 0.152, 0.854, -0.427],
        [d * 0.338, 0.948, -0.373],
        [d * 0.485, 1.021, -0.16],
        [d * 0.539, 0.952, 0.118],
        [d * 0.438, 0.78, 0.373],
      ],
      2,
      7
    )
    for (let i = 0; i < 3; i++) {
      const y = 0.594 + i * 0.087
      line(
        f,
        i === 1 ? gold : brass,
        0.012,
        [
          [d * 0.273, y, -0.516],
          [d * 0.421, y + 0.027, -0.471],
          [d * 0.495, y + 0.075, -0.453],
        ],
        2
      )
    }
    // 背部两根排气管与露出的受力铜索。
    f.pipe(
      [
        [d * 0.359, 0.321, 0.321, 0.081],
        [d * 0.414, 0.68, 0.39, 0.095],
        [d * 0.469, 1.128, 0.396, 0.098],
      ],
      blackGold,
      9,
      2
    )
    f.pipe(
      [
        [d * 0.454, 1.023, 0.392, 0.115],
        [d * 0.469, 1.122, 0.396, 0.119],
        [d * 0.475, 1.169, 0.398, 0.1],
      ],
      brass,
      10
    )
    f.ell([d * 0.475, 1.169, 0.398], [0.081, 0.012, 0.081], gap, 8, 5)
    f.ell([d * 0.476, 1.176, 0.398], [0.06, 0.009, 0.059], sealFire, 8, 5)
    for (let j = 0; j < 4; j++)
      f.ring(0.722 + 0.073 * j, d * (0.419 + 0.009 * j), 0.392, 0.099, 0.012, j % 2 ? bronze : brass, 11, 4)
    for (let j = 0; j < 3; j++) {
      const x = 0.37 + j * 0.09
      f.ell([d * x, 0.524 + 0.085 * j, -0.48 + 0.045 * j], [0.021, 0.021, 0.014], brass, 6, 4)
      line(
        f,
        copper,
        0.014,
        [
          [d * 0.284, 0.78 - 0.043 * j, -0.472],
          [d * 0.417, 0.816 - 0.043 * j, -0.434],
          [d * 0.537, 0.907 - 0.052 * j, -0.329],
        ],
        2
      )
    }
    line(
      f,
      brass,
      0.032,
      [
        [d * 0.307, 0.79, 0.461],
        [d * 0.42, 0.934, 0.427],
        [d * 0.544, 0.946, 0.302],
        [d * 0.64, 0.845, 0.171],
      ],
      2,
      7
    )
  }
  shell(
    f,
    [
      [0.924, 0.396, 0.351],
      [0.997, 0.399, 0.353],
      [1.09, 0.318, 0.283],
    ],
    bronze
  )
  shell(
    f,
    [
      [1.032, 0.312, 0.286],
      [1.144, 0.288, 0.266],
    ],
    gap
  )
  for (const y of [1.054, 1.109]) f.ring(y, 0, 0, 0.287, 0.019, brass, 16)
  // 胸甲炉膛和与之啮合的齿轮。
  f.ell([0, 0.63, -0.473], [0.328, 0.328, 0.097], dark, 18, 11)
  ringXY(f, bronze, 0, 0.63, -0.524, 0.304, 0.037, 24)
  f.strip(
    5,
    33,
    (i, j) => {
      const a = (TAU * j) / 32,
        r = 0.267 + 0.017 * i
      f.pt(r * sin(a), 0.63 + r * cos(a), -0.581 + 0.006 * (i - 2) ** 2, blackGold, i === 0 || i === 4 ? 0.67 : 1)
      mapPoint(f, j / 16, (585 + i * 41 - 300) / 1700)
    },
    false,
    true
  )
  ringXY(f, brass, 0, 0.63, -0.567, 0.332, 0.011, 30)
  ringXY(f, gold, 0, 0.63, -0.561, 0.261, 0.014, 20)
  rivets(f, 0, 0.63, -0.583, 0.299, 12, 0.017, gold)
  f.ell([0, 0.63, -0.544], [0.231, 0.233, 0.072], flame, 16, 8)
  f.ell([0, 0.63, -0.594], [0.103, 0.106, 0.033], ember, 12, 7)
  // 背后切绳靶点，数层交叠的同心绞索围成红结。
  f.ell([0, 0.606, 0.43], [0.417, 0.389, 0.123], dark, 16, 9)
  gear(f, 0, 0.602, 0.52, 0.359, 14, bronze, true)
  for (const d of pair) {
    const loop: Spline[] = []
    for (let i = 0; i <= 22; i++) {
      const a = (TAU * i) / 22
      loop.push([d * 0.284 * sin(a * 2), 0.615 + 0.314 * cos(a), 0.596 + d * 0.038 * sin(a), 0.04])
    }
    const base = f.cut.length
    f.pipe(loop, d === 1 ? silk : red, 8, 2)
    for (let i = base; i < f.cut.length; i += 3) {
      f.cut[i] *= 0.368
      f.cut[i + 1] *= 6
      f.cut[i + 2] = 5
    }
    line(
      f,
      silk,
      0.036,
      [
        [d * 0.024, 0.64, 0.632],
        [d * 0.069, 0.383, 0.627],
        [d * 0.132, 0.213, 0.536],
        [d * 0.224, 0.109, 0.412],
      ],
      2
    )
  }
  for (const d of pair) {
    const lace: Spline[] = []
    for (let j = 0; j <= 24; j++) {
      const a = (TAU * j) / 24
      lace.push([
        d * 0.206 * cos(a),
        0.618 + 0.167 * sin(a) * cos(a) * 2,
        0.636 + 0.045 * sin(3 * a + d * 2),
        0.026,
      ])
    }
    f.pipe(lace, d === 1 ? red : silk, 6, 1)
    line(
      f,
      brass,
      0.009,
      [
        [d * 0.09, 0.315, 0.594],
        [d * 0.193, 0.351, 0.592],
        [d * 0.204, 0.449, 0.589],
        [d * 0.189, 0.505, 0.577],
      ],
      2
    )
  }
  f.ell([0, 0.615, 0.683], [0.116, 0.116, 0.065], blackGold, 11, 7)
  ringXY(f, shine, 0, 0.614, 0.728, 0.081, 0.014, 14)
  f.ell([0, 0.614, 0.729], [0.062, 0.062, 0.038], flame, 10, 6)
}
function coreLock(f: Forge) {
  gear(f, 0, 0, 0, 0.24, 12, bronze)
  for (let i = 0; i < 8; i++) {
    const a = i * PI * 0.25
    const p = (k: number, r: number, z: number, w: number): Spline => [sin(a + k) * r, cos(a + k) * r, z, w]
    f.pipe(
      [
        p(0.03, 0.022, -0.024, 0.009),
        p(0.047, 0.082, -0.02, 0.015),
        p(0.231, 0.129, -0.019, 0.018),
        p(0.182, 0.187, -0.02, 0.01),
      ],
      blackGold,
      6,
      2
    )
    f.pipe(
      [p(0.144, 0.138, -0.019, 0.006), p(0.19, 0.153, -0.021, 0.007), p(0.284, 0.182, -0.024, 0.003)],
      heated,
      5,
      1
    )
  }
  ringXY(f, brass, 0, 0, -0.019, 0.069, 0.014, 16)
  ringXY(f, gold, 0, 0, -0.018, 0.193, 0.007, 22)
  f.ell([0, 0, -0.029], [0.048, 0.048, 0.021], ember, 10, 6)
}
function helm(f: Forge) {
  f.ell([0, 0.035, 0.016], [0.329, 0.377, 0.317], dark, 18, 12)
  // 青铜傩面。发亮眼缝在眉骨与颧甲中间留有实际空间。
  f.pipe(
    [
      [0, -0.312, -0.184, 0.075, 0.074],
      [0, -0.226, -0.229, 0.213, 0.109],
      [0, -0.093, -0.193, 0.274, 0.146],
      [0, 0.071, -0.155, 0.264, 0.173],
      [0, 0.17, -0.126, 0.255, 0.127],
    ],
    blue,
    14,
    2
  )
  for (const d of pair) {
    const p = (x: number, y: number, z: number, r: number, h: number): Spline => [d * x, y, z, r, h]
    f.pipe(
      [
        p(0.026, 0.001, -0.332, 0.008, 0.013),
        p(0.073, 0.007, -0.337, 0.063, 0.02),
        p(0.181, 0.037, -0.296, 0.067, 0.027),
        p(0.273, 0.108, -0.22, 0.008, 0.011),
      ],
      gap,
      8,
      3,
      axisY
    )
    f.pipe(
      [
        p(0.042, -0.002, -0.361, 0.001, 0.002),
        p(0.082, 0.001, -0.36, 0.017, 0.011),
        p(0.147, 0.026, -0.338, 0.016, 0.014),
        p(0.209, 0.058, -0.302, 0.009, 0.006),
        p(0.236, 0.081, -0.277, 0.001, 0.001),
      ],
      ember,
      8,
      2,
      axisY
    )
    chase(
      f,
      [
        p(0.019, 0.016, -0.388, 0.006, 0.011),
        p(0.076, 0.059, -0.367, 0.043, 0.042),
        p(0.164, 0.097, -0.331, 0.048, 0.041),
        p(0.277, 0.139, -0.257, 0.032, 0.031),
        p(0.362, 0.223, -0.169, 0.003, 0.003),
      ],
      bronze,
      10,
      3,
      axisY
    )
    line(
      f,
      gold,
      0.009,
      [
        [d * 0.031, 0.006, -0.393],
        [d * 0.076, 0.026, -0.397],
        [d * 0.153, 0.058, -0.364],
        [d * 0.254, 0.102, -0.296],
        [d * 0.331, 0.175, -0.244],
      ],
      2
    )
    chase(
      f,
      [
        p(0.027, -0.064, -0.361, 0.021, 0.019),
        p(0.136, -0.051, -0.347, 0.048, 0.036),
        p(0.235, -0.026, -0.295, 0.06, 0.048),
        p(0.302, 0.057, -0.231, 0.012, 0.011),
      ],
      blackGold,
      10,
      2,
      axisY,
      true
    )
    line(
      f,
      brass,
      0.012,
      [
        [d * 0.037, -0.042, -0.391],
        [d * 0.151, -0.015, -0.367],
        [d * 0.24, 0.036, -0.308],
        [d * 0.288, 0.081, -0.262],
      ],
      2
    )
    f.pipe(
      [
        p(0.037, -0.107, -0.372, 0.016, 0.021),
        p(0.103, -0.111, -0.369, 0.032, 0.031),
        p(0.174, -0.136, -0.352, 0.027, 0.031),
        p(0.214, -0.102, -0.317, 0.019, 0.016),
        p(0.25, -0.105, -0.296, 0.006, 0.006),
      ],
      brass,
      9,
      3,
      axisY
    )
    f.pipe(
      [
        p(0.123, -0.249, -0.288, 0.033, 0.022),
        p(0.141, -0.186, -0.357, 0.039, 0.031),
        p(0.166, -0.131, -0.387, 0.017, 0.014),
        p(0.204, -0.066, -0.358, 0.002, 0.001),
      ],
      ivory,
      8,
      2
    )
    f.pipe(
      [
        p(0.021, -0.108, -0.365, 0.017, 0.024),
        p(0.069, -0.159, -0.348, 0.059, 0.036),
        p(0.109, -0.147, -0.331, 0.048, 0.032),
        p(0.181, -0.219, -0.287, 0.023, 0.023),
      ],
      gap,
      8,
      2,
      axisY
    )
    for (let i = 0; i < 3; i++) {
      const x = 0.024 + i * 0.038
      line(
        f,
        i === 1 ? heated : bronze,
        0.012,
        [
          [d * x, -0.137, -0.402 + x * 0.16],
          [d * x, -0.187, -0.396 + x * 0.131],
          [d * x, -0.242 + x * 0.089, -0.366 + x * 0.233],
        ],
        2
      )
    }
    line(
      f,
      brass,
      0.009,
      [
        [d * 0.02, -0.259, -0.371],
        [d * 0.133, -0.231, -0.343],
        [d * 0.218, -0.147, -0.277],
        [d * 0.276, -0.022, -0.244],
      ],
      2
    )
    for (let i = 0; i < 4; i++) {
      const y = 0.158 - 0.101 * i
      f.pipe(
        [
          p(0.247, y, -0.129, 0.078, 0.074),
          p(0.329, y - 0.061, -0.047, 0.079, 0.069),
          p(0.331 + i * 0.031, y - 0.104, 0.166, 0.081, 0.071),
          p(0.364 + i * 0.037, y - 0.146, 0.307, 0.014, 0.016),
        ],
        i % 2 ? steel : blue,
        8,
        2,
        axisY
      )
      line(
        f,
        brass,
        0.012,
        [
          [d * 0.292, y - 0.06, -0.172],
          [d * 0.392, y - 0.09, -0.068],
          [d * (0.399 + i * 0.03), y - 0.135, 0.182],
          [d * (0.364 + i * 0.037), y - 0.146, 0.301],
        ],
        2
      )
    }
    boss(f, d, d * 0.32, 0.146, -0.013, 0.098)
  }
  f.pipe(
    [
      [0, -0.149, -0.36, 0.017, 0.013],
      [0, -0.089, -0.387, 0.056, 0.051],
      [0, 0.05, -0.334, 0.027, 0.036],
      [0, 0.182, -0.318, 0.042, 0.024],
    ],
    bronze,
    10,
    2
  )
  line(
    f,
    gold,
    0.009,
    [
      [0, 0.16, -0.342],
      [0, 0.064, -0.372],
      [0, -0.093, -0.432],
    ],
    2
  )
  chase(
    f,
    [
      [0, -0.347, -0.239, 0.071, 0.056],
      [0, -0.287, -0.294, 0.131, 0.076],
      [0, -0.219, -0.295, 0.129, 0.067],
      [0, -0.187, -0.284, 0.113, 0.042],
    ],
    bronze,
    12,
    2
  )
  for (const d of pair) {
    line(
      f,
      brass,
      0.011,
      [
        [d * 0.008, -0.35, -0.285],
        [d * 0.086, -0.301, -0.344],
        [d * 0.131, -0.242, -0.325],
      ],
      2
    )
    line(
      f,
      bronze,
      0.018,
      [
        [d * 0.187, -0.19, -0.288],
        [d * 0.233, -0.13, -0.289],
        [d * 0.271, -0.034, -0.259],
        [d * 0.297, 0.076, -0.181],
      ],
      2
    )
  }
  // 兜鍪从盔檐向后展开，左右雕翼代替大面积遮脸的冠饰。
  shell(
    f,
    [
      [0.11, 0.358, 0.345],
      [0.18, 0.378, 0.377],
      [0.286, 0.316, 0.323],
      [0.385, 0.226, 0.238],
      [0.464, 0.082, 0.091],
    ],
    steel,
    24
  )
  brocade(
    f,
    [
      [0.136, 0.378, 0.376],
      [0.17, 0.383, 0.38],
      [0.223, 0.361, 0.361],
    ],
    ink,
    24,
    2,
    745,
    581
  )
  brocade(
    f,
    [
      [0.228, 0.357, 0.357],
      [0.287, 0.326, 0.33],
      [0.383, 0.231, 0.243],
      [0.444, 0.127, 0.133],
    ],
    blue,
    24,
    2,
    1808,
    1655
  )
  f.ring(0.136, 0, 0, 0.364, 0.027, brass, 20)
  f.ring(0.22, 0, 0, 0.359, 0.011, bronze, 24)
  for (let i = 0; i < 8; i++) {
    const a = (TAU * i) / 8
    line(
      f,
      i % 2 ? blackGold : brass,
      0.012,
      [
        [0.368 * sin(a), 0.208, 0.368 * cos(a)],
        [0.311 * sin(a), 0.315, 0.314 * cos(a)],
        [0.192 * sin(a), 0.409, 0.192 * cos(a)],
        [0.074 * sin(a), 0.462, 0.074 * cos(a)],
      ],
      2
    )
    f.ell([0.379 * sin(a), 0.188, 0.379 * cos(a)], [0.016, 0.016, 0.016], gold, 6, 4)
  }
  for (const d of pair) {
    for (let i = 0; i < 3; i++) {
      const x = 0.305 + i * 0.066,
        y = 0.21 - 0.012 * i
      chase(
        f,
        [
          [d * 0.279, y, -0.175, 0.062, 0.037],
          [d * (x + 0.048), 0.262, -0.167, 0.071, 0.039],
          [d * (x + 0.141), 0.357 + i * 0.009, -0.127, 0.047, 0.032],
          [d * (x + 0.184), 0.643 - i * 0.094, 0.032, 0.001, 0.001],
        ],
        i === 0 ? bronze : i === 1 ? teal : cinnabar,
        8,
        3,
        axisX
      )
      f.pipe(
        [
          [d * x, y, -0.211, 0.009],
          [d * (x + 0.095), 0.299, -0.204, 0.012],
          [d * (x + 0.156), 0.38, -0.154, 0.01],
          [d * (x + 0.182), 0.616 - i * 0.093, 0.012, 0.001],
        ],
        gold,
        5,
        2
      )
    }
    f.pipe(
      [
        [d * 0.288, 0.126, -0.171, 0.017],
        [d * 0.397, 0.172, -0.198, 0.024],
        [d * 0.527, 0.203, -0.157, 0.009],
        [d * 0.563, 0.271, -0.133, 0.002],
      ],
      brass,
      5,
      2
    )
  }
  f.pipe(
    [
      [0, 0.086, -0.367, 0.009, 0.018],
      [0, 0.203, -0.364, 0.08, 0.046],
      [0, 0.279, -0.327, 0.066, 0.041],
      [0, 0.379, -0.234, 0.009, 0.014],
    ],
    brass,
    9,
    2
  )
  f.ell([0, 0.213, -0.404], [0.039, 0.067, 0.019], flame, 10, 7)
  f.lathe(
    [
      [0.421, 0.089],
      [0.446, 0.109],
      [0.473, 0.111],
      [0.512, 0.096],
      [0.557, 0.063],
      [0.571, 0.042],
    ],
    bronze,
    14
  )
  for (const y of [0.438, 0.481, 0.523]) f.ring(y, 0, 0, 0.104 - (y - 0.438) * 0.15, 0.011, brass, 14, 4)
}
function plume(f: Forge) {
  // 一束盔缨由外翻的丝簇组成。每簇疏密和断梢不同，脊线略随重锤的惯性摆动。
  for (let i = 0; i < 28; i++) {
    const a = (TAU * i) / 28,
      r = i % 3 === 0 ? 0.051 : 0.124,
      k = sin(a),
      b = cos(a)
    const x = k * r,
      z = b * r,
      fly = i % 5 === 1,
      w = fly ? 0.019 : 0.047
    const first = f.cut.length
    f.pipe(
      [
        [0.21 * x, 0.001, z * 0.24, w * 0.674, w * 0.62],
        [x * 0.554, 0.147 + z * 0.24, 0.038 + z * 0.46, w * 1.04, w],
        [x, 0.27 + z * 0.484, 0.217 + z * 0.557, w * 1.127, w * 0.96],
        [x * 1.37, 0.259 + z * 0.724, 0.439 + z * 0.493, w * 1.309, w],
        [x * 1.62, 0.156 + z * 0.937, 0.677 + z * 0.861, w * 0.96, w * 0.665],
        [x * 1.721, -0.054 + z * 1.016, 0.878 + z * 0.658, w * 0.604, w * 0.426],
        [
          x * 1.736 + 0.046 * sin(a * 5),
          -0.204 + z * 1.179 + 0.069 * cos(a * 4),
          0.961 + z * 0.551 + 0.056 * cos(a * 5),
          0.001,
          0.001,
        ],
      ],
      i % 5 === 4 ? braid : i % 3 === 0 ? silk : red,
      6,
      2
    )
    for (let j = first; j < f.cut.length; j += 3) {
      f.cut[j] *= 0.481
      f.cut[j + 1] *= 2.06
      f.cut[j + 2] = 5
    }
  }
}

// 甲裙及兵器

function faulds(f: Forge) {
  f.strip(5, 48, (i, _j, a) => {
    const k = i / 4,
      r = 0.577 - 0.168 * k + 0.009 * cos(24 * a)
    f.pt(r * sin(a), -0.532 - 0.031 * abs(cos(a)) + 0.65 * k, 0.85 * r * cos(a), braid, 0.543 + 0.13 * cos(24 * a))
  })
  shell(
    f,
    [
      [-0.036, 0.419, 0.362],
      [0.104, 0.427, 0.366],
    ],
    red
  )
  brocade(
    f,
    [
      [-0.061, 0.474, 0.392],
      [-0.017, 0.484, 0.401],
      [0.019, 0.484, 0.398],
      [0.104, 0.461, 0.394],
      [0.137, 0.435, 0.357],
    ],
    blackGold,
    24
  )
  for (const y of [-0.035, 0.119])
    shell(
      f,
      [
        [y, 0.469, 0.401],
        [y + 0.019, 0.473, 0.405],
      ],
      brass
    )
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) * TAU) / 12,
      drop = 0.062 * abs(cos(a))
    const c = (r: number, y: number, offset = 0): XYZ => [r * sin(a + offset), y, 0.844 * r * cos(a + offset)]
    const P = i % 6 === 0 || i % 6 === 5 ? red : i % 2 ? steel : blue
    for (let row = 0; row < 3; row++) {
      const y = -0.021 - 0.139 * row,
        r = 0.524 + row * 0.039
      const pos = (k: number, e: number): XYZ =>
        c(
          r + [0.04, 0.054, 0.043, -0.014][k],
          y + [-0.183, -0.157, -0.103, 0.038][k] - drop - 0.061 * abs(e),
          e * 0.233
        )
      f.strip(
        4,
        7,
        (k, j) => {
          const e = (j - 3) / 3,
            [x, y, z] = pos(k, e)
          f.pt(x, y, z, k === 0 ? bronze : P, 0.96 - 0.294 * abs(e))
          if (row === 2) mapPoint(f, j / 18 + 0.335 * (i % 3), (1864 - k * 67 - 300) / 1700)
        },
        false
      )
      line(
        f,
        row === 2 ? brass : blackGold,
        0.011,
        [-1, -0.5, 0, 0.5, 1].map((e) => pos(1, e))
      )
      if (row === 2 || abs(cos(a)) > 0.79)
        for (const e of [-0.71, 0.71]) f.ell(pos(2, e), [0.017, 0.018, 0.018], brass, 6, 4)
    }
    f.ell(c(0.481, 0.045), [0.026, 0.026, 0.027], gold, 6, 4)
  }
  f.ell([0, 0.039, -0.424], [0.157, 0.118, 0.056], bronze, 12, 7)
  ringXY(f, gold, 0, 0.039, -0.461, 0.089, 0.017, 12)
  f.ell([0, 0.039, -0.487], [0.042, 0.043, 0.015], jade, 8, 6)
  for (const d of pair) pendant(f, [d * 0.323, -0.067, -0.4], 0.458)
}
function spaulder(f: Forge) {
  brocade(
    f,
    [
      [0.019, 0.296, 0.274],
      [0.128, 0.394, 0.376],
      [0.267, 0.337, 0.344],
      [0.359, 0.244, 0.248],
      [0.414, 0.061, 0.083],
    ],
    blue,
    24,
    2,
    1924,
    1501
  )
  for (let i = 0; i < 3; i++) {
    const r = 0.423 - 0.028 * i,
      h = 0.196 - 0.126 * i
    const rows = [
      [h - 0.158, r - 0.017, r * 0.929],
      [h - 0.123, r, r * 0.96],
      [h - 0.068, r - 0.01, r * 0.922],
      [h + 0.033, r - 0.061, r * 0.819],
    ]
    if (i === 1) shell(f, rows, steel, 24)
    else brocade(f, rows, i === 0 ? blackGold : steel, 24, 2, i === 0 ? 1829 : 741, i === 0 ? 1626 : 573)
    shell(
      f,
      [
        [h - 0.156, r, r * 0.957],
        [h - 0.131, r + 0.004, r * 0.964],
      ],
      i === 0 ? gold : brass,
      14
    )
    for (let j = -1; j <= 1; j++) {
      const a = j * 0.465
      f.ell([r * sin(a), h - 0.082, -0.928 * r * cos(a)], [0.022, 0.023, 0.023], gold, 6, 4)
    }
  }
  ringXY(f, brass, 0, 0.119, -0.389, 0.119, 0.019, 18)
  f.ell([0, 0.124, -0.384], [0.116, 0.117, 0.043], dark, 10, 6)
  gear(f, 0, 0.12, -0.437, 0.091, 9, copper)
  f.ell([0, 0.123, -0.443], [0.042, 0.045, 0.021], heated, 8, 5)
  for (const d of pair) {
    const l = (x: number, y: number, z: number, w: number, h: number): Spline => [d * x, y, z, w, h]
    chase(
      f,
      [
        l(0.077, 0.305, 0.044, 0.102, 0.121),
        l(0.195, 0.331, 0.028, 0.124, 0.137),
        l(0.347, 0.334, 0.018, 0.102, 0.105),
        l(0.472, 0.453, 0.073, 0.003, 0.005),
      ],
      bronze,
      9,
      3,
      axisY
    )
    f.pipe(
      [
        l(0.07, 0.269, -0.289, 0.029, 0.029),
        l(0.154, 0.323, -0.253, 0.054, 0.046),
        l(0.269, 0.295, -0.201, 0.039, 0.042),
        l(0.374, 0.318, -0.146, 0.033, 0.027),
        l(0.463, 0.433, -0.036, 0.003, 0.003),
      ],
      bronze,
      8,
      2,
      axisY
    )
    line(
      f,
      gold,
      0.008,
      [
        [d * 0.103, 0.303, -0.307],
        [d * 0.172, 0.339, -0.293],
        [d * 0.287, 0.316, -0.239],
        [d * 0.391, 0.338, -0.164],
        [d * 0.45, 0.404, -0.084],
      ],
      2
    )
    line(
      f,
      gold,
      0.014,
      [
        [d * 0.043, 0.358, -0.122],
        [d * 0.181, 0.391, -0.121],
        [d * 0.363, 0.368, -0.079],
        [d * 0.462, 0.441, 0.052],
      ],
      2
    )
    for (let i = 0; i < 2; i++) {
      line(
        f,
        i ? gold : brass,
        0.013,
        [
          [d * 0.119, 0.218, -0.342],
          [d * 0.201, 0.244 - i * 0.104, -0.303],
          [d * 0.262, 0.182 - i * 0.047, -0.259],
          [d * 0.271, 0.124 - i * 0.043, -0.268],
        ],
        2
      )
    }
  }
}
function hinge(f: Forge, arm: boolean) {
  const r = arm ? 0.161 : 0.208,
    L = arm ? 0.582 : 0.532
  f.pipe(
    [
      [0, 0.062, 0, r * 0.817],
      [0, -0.437, 0, r * 0.755],
      [0, -L, 0, r * 0.654],
    ],
    steel,
    10
  )
  for (const d of pair)
    line(
      f,
      brass,
      0.036,
      [
        [d * r * 0.52, -0.013, -r * 0.769],
        [d * r * 0.52, -L, -r * 0.769],
      ],
      1,
      7
    )
  f.ell([0, -L, 0], [r, r, r], dark, 12, 7)
  for (const d of pair) boss(f, d, r * d, -L, 0, r * 0.701)
}
function bracer(f: Forge) {
  f.lathe(
    [
      [-0.552, 0.086],
      [-0.507, 0.139],
      [-0.476, 0.139],
      [-0.143, 0.162],
      [-0.09, 0.191],
      [-0.048, 0.137],
      [-0.033, 0.096],
    ],
    blackGold,
    12
  )
  brocade(
    f,
    [
      [-0.501, 0.134, 0.129],
      [-0.426, 0.186, 0.186],
      [-0.257, 0.206, 0.201],
      [-0.134, 0.238, 0.236],
      [-0.086, 0.182, 0.193],
    ],
    blue,
    18,
    2,
    1818,
    992
  )
  for (let i = 0; i < 3; i++) {
    const y = -0.147 - 0.14 * i,
      r = 0.229 - i * 0.023
    shell(
      f,
      [
        [y - 0.035, r - 0.009, r - 0.009],
        [y - 0.013, r + 0.008, r + 0.008],
        [y + 0.023, r, r],
      ],
      i === 1 ? bronze : brass,
      12
    )
  }
}
function shin(f: Forge) {
  shell(
    f,
    [
      [-0.512, 0.136, 0.149],
      [-0.398, 0.183, 0.185],
      [-0.247, 0.209, 0.229],
      [-0.085, 0.245, 0.263],
      [-0.041, 0.216, 0.217],
    ],
    blue,
    18
  )
  for (let i = 0; i < 3; i++)
    f.ring(-0.119 - i * 0.147, 0, 0, 0.237 - i * 0.029, 0.022, i === 1 ? bronze : brass, 12)
  f.ell([0, -0.04, -0.201], [0.184, 0.193, 0.079], bronze, 11, 7)
  ringXY(f, brass, 0, -0.035, -0.263, 0.147, 0.02, 12)
  f.ell([0, -0.037, -0.273], [0.106, 0.108, 0.042], steel, 8, 6)
  ringXY(f, bronze, 0, -0.041, -0.297, 0.074, 0.011, 12)
  f.ell([0, -0.041, -0.308], [0.039, 0.041, 0.024], gold, 8, 5)
  for (const d of pair)
    line(
      f,
      brass,
      0.013,
      [
        [0, -0.396, -0.191],
        [d * 0.103, -0.251, -0.214],
        [d * 0.129, -0.121, -0.203],
      ],
      2
    )
}
function boot(f: Forge) {
  shell(
    f,
    [
      [-0.142, 0.159, 0.242, 1, 0, -0.098],
      [-0.129, 0.232, 0.344, 0.8, 0, -0.132],
      [-0.072, 0.242, 0.354, 0.91, 0, -0.13],
      [-0.029, 0.243, 0.356, 1, 0, -0.129],
      [0.028, 0.226, 0.318, 1, 0, -0.105],
      [0.119, 0.173, 0.218, 1, 0, -0.043],
      [0.137, 0.04, 0.05, 0.71, 0, 0],
    ],
    steel,
    12
  )
  shell(
    f,
    [
      [-0.085, 0.244, 0.353, 1, 0, -0.132],
      [-0.054, 0.247, 0.362, 1, 0, -0.132],
    ],
    brass,
    12
  )
  chase(
    f,
    [
      [0, -0.013, -0.164, 0.225, 0.117],
      [0, 0.001, -0.339, 0.19, 0.118],
      [0, 0.012, -0.456, 0.129, 0.076],
      [0, 0.103, -0.512, 0.004, 0.003],
    ],
    bronze,
    12,
    2
  )
  for (let i = 0; i < 3; i++) {
    const z = -0.153 - 0.07 * i,
      w = 0.204 - 0.012 * i
    line(
      f,
      i === 0 ? gold : brass,
      0.011,
      [
        [-w, 0.05, z],
        [-w * 0.6, 0.115, z - 0.009],
        [0, 0.135, z - 0.018],
        [w * 0.6, 0.115, z - 0.009],
        [w, 0.05, z],
      ],
      2
    )
  }
  for (const d of pair) {
    line(
      f,
      brass,
      0.018,
      [
        [d * 0.157, 0.031, -0.216],
        [d * 0.127, 0.089, -0.327],
        [d * 0.056, 0.093, -0.434],
        [0, 0.108, -0.51],
      ],
      2
    )
  }
}
function fist(f: Forge) {
  f.ell([0, -0.01, 0.044], [0.133, 0.154, 0.109], dark, 10, 6)
  for (let i = 0; i < 4; i++) {
    const z = 0.124 - i * 0.061
    f.pipe(
      [
        [-0.075, 0.061, z, 0.044],
        [0.073, 0.069, z, 0.047],
        [0.12, 0.033, z, 0.05],
        [0.097, -0.088, z, 0.043],
        [0.011, -0.101, z, 0.034],
      ],
      i % 2 ? bronze : steel,
      6,
      2
    )
  }
  f.pipe(
    [
      [-0.093, 0.044, -0.018, 0.05],
      [-0.073, -0.022, -0.111, 0.048],
      [0.029, -0.079, -0.078, 0.043],
    ],
    brass,
    7,
    2
  )
}

// 负重的武器沿 -Z 伸出，锤面朝本地 -Y，用独立关节在锤头落地时强制校正锤柄角度。
function hammerMesh(f: Forge) {
  f.pipe(
    [
      [0, 0, 0.389, 0.077],
      [0, 0, 0.314, 0.061],
      [0, 0, -0.929, 0.059],
      [0, 0, -1.072, 0.121],
    ],
    blackGold,
    10
  )
  for (let i = 0; i < 13; i++) {
    const z = 0.184 - i * 0.042
    ringXY(f, i % 2 ? red : braid, 0, 0, z, 0.066, 0.019, 10)
  }
  for (const z of [0.338, 0.229, -0.379, -0.478, -0.614, -0.8]) ringXY(f, brass, 0, 0, z, 0.082, 0.018, 10)
  f.ell([0, 0, 0.374], [0.111, 0.111, 0.098], brass, 12, 7)
  pendant(f, [0, -0.081, 0.366], 0.246)
  const z = -1.081
  function block(y: number, s: number, b: number, h: number, p: P) {
    shell(
      f,
      [
        [y - h * 0.5, s * 0.92, b * 0.92, 0.67, 0, z],
        [y - h * 0.43, s, b, 1, 0, z],
        [y + h * 0.409, s, b, 1, 0, z],
        [y + h * 0.5, s * 0.916, b * 0.914, 0.71, 0, z],
      ],
      p,
      8
    )
  }
  block(0, 0.357, 0.336, 0.72, steel)
  // 八棱铸锤的两轨铜箍之间留出火槽。热度由起手、蓄劲和落点三段驱动。
  brocade(
    f,
    [
      [-0.221, 0.359, 0.342, 1, 0, z],
      [-0.11, 0.361, 0.343, 1, 0, z],
      [0.067, 0.361, 0.343, 1, 0, z],
      [0.22, 0.359, 0.342, 1, 0, z],
    ],
    steel,
    8,
    2,
    1514,
    1002
  )
  for (const d of pair) {
    block(d * 0.231, 0.364, 0.351, 0.042, sealFire)
    block(d * 0.314, 0.399, 0.378, 0.135, bronze)
    brocade(
      f,
      [
        [d * 0.314 - 0.054, 0.404, 0.387, 1, 0, z],
        [d * 0.314, 0.406, 0.388, 1, 0, z],
        [d * 0.314 + 0.053, 0.404, 0.387, 1, 0, z],
      ],
      blackGold,
      8,
      2,
      742,
      572
    )
    block(d * 0.387, 0.412, 0.401, 0.044, brass)
    block(d * 0.454, 0.382, 0.367, 0.094, steel)
    brocade(
      f,
      [
        [d * 0.454 - 0.042, 0.384, 0.372, 1, 0, z],
        [d * 0.454 + 0.042, 0.384, 0.372, 1, 0, z],
      ],
      steel,
      8,
      2,
      1833,
      1658
    )
    shell(
      f,
      [
        [d * 0.501 - 0.012, 0.001, 0.001, 1, 0, z],
        [d * 0.501 - 0.008, 0.358, 0.346, 1, 0, z],
        [d * 0.501 + 0.009, 0.365, 0.349, 1, 0, z],
        [d * 0.501 + 0.012, 0.001, 0.001, 1, 0, z],
      ],
      d === 1 ? bronze : dark,
      8
    )
    f.strip(
      4,
      17,
      (i, j) => {
        const r = [0.001, 0.195, 0.261, 0.319][i] * (j % 2 ? 0.923 : 1)
        const a = (TAU * j) / 16,
          x = r * sin(a),
          h = r * cos(a)
        f.pt(x, d * 0.516, z + h, heated)
        mapPoint(f, 0.166 + (0.155 * x) / 0.319, (1265 + (243 * h) / 0.319 - 300) / 1700)
      },
      false,
      d === 1
    )
    f.ring(d * 0.514, 0, z, 0.267, 0.009, brass, 16, 4)
    for (let j = 0; j < 8; j++) {
      const a = ((j + 0.5) * PI) / 4,
        x = 0.366 * sin(a),
        b = 0.353 * cos(a)
      f.ell([x, d * 0.314, z + b], [0.03, 0.031, 0.029], gold, 6, 4)
      line(
        f,
        bronze,
        0.032,
        [
          [x * 0.865, d * 0.11, z + b * 0.878],
          [x * 0.95, d * 0.207, z + b * 0.931],
          [x, d * 0.267, z + b],
        ],
        1,
        6
      )
    }
    ringXY(f, bronze, 0, 0, z + 0.323 * d, 0.188, 0.035, 14)
    f.ell([0, 0, z + 0.32 * d], [0.169, 0.161, 0.051], dark, 10, 7)
  }
  gear(f, 0, 0, z - 0.386, 0.14, 9, brass)
  f.ell([0, 0, z - 0.397], [0.063, 0.066, 0.029], sealFire, 10, 6)
  ringXY(f, brass, 0, 0, z - 0.411, 0.069, 0.009, 14)
  rivets(f, 0, 0, z - 0.368, 0.185, 10, 0.017, gold)
  for (const d of pair) {
    boss(f, d, d * 0.362, 0, z, 0.144)
    f.ell([d * 0.421, 0, z], [0.019, 0.051, 0.05], ember, 8, 5)
  }
}

function shieldMesh(f: Forge) {
  // 十六瓣铜盾。环带上的篆纹与外层铆钉错开，盾心的兽首让出铜环转动的空间。
  const contour = [
    [0.002, -0.232],
    [0.244, -0.221],
    [0.301, -0.209],
    [0.333, -0.187],
    [0.421, -0.169],
    [0.508, -0.13],
    [0.543, -0.127],
    [0.612, -0.121],
    [0.638, -0.091],
    [0.64, -0.036],
    [0.64, 0.031],
    [0.588, 0.087],
    [0.161, 0.134],
    [0.002, 0.141],
  ]
  f.strip(
    contour.length,
    33,
    (i, j) => {
      const [r, z] = contour[i],
        a = (TAU * j) / 32
      const rr = r * (i > 3 && j % 2 ? 0.981 : 1)
      f.pt(
        rr * sin(a),
        rr * cos(a) * 1.107,
        z,
        i === 7 || i === 8 ? brass : i === 2 || i === 5 || i === 9 ? bronze : blue
      )
      if (i > 4 && i < 8) mapPoint(f, j / 16, ([0, 0, 0, 0, 0, 584, 646, 744][i] - 300) / 1700)
    },
    false,
    true
  )
  for (const [r, z, w] of [
    [0.284, -0.212, 0.021],
    [0.329, -0.194, 0.011],
    [0.513, -0.134, 0.013],
    [0.609, -0.117, 0.018],
    [0.628, -0.033, 0.011],
    [0.582, 0.077, 0.013],
  ]) {
    const path: Spline[] = []
    for (let i = 0; i <= 16; i++) {
      const a = (TAU * i) / 16
      path.push([r * sin(a), r * 1.107 * cos(a), z, w])
    }
    f.pipe(path, r === 0.329 ? gold : brass, 5, 1, axisZ)
  }
  for (let j = 0; j < 16; j++) {
    const a = ((j + 0.5) * PI) / 8,
      x = sin(a),
      y = cos(a)
    f.ell([x * 0.563, y * 0.622, -0.129], [0.02, 0.022, 0.021], gold, 7, 4)
    const polar = (r: number, b: number, z: number): XYZ => [r * sin(a + b), r * 1.107 * cos(a + b), z]
    line(f, j % 2 ? bronze : brass, 0.011, [
      polar(0.336, 0, -0.196),
      polar(0.42, -0.111, -0.18),
      polar(0.492, 0, -0.147),
      polar(0.42, 0.113, -0.18),
      polar(0.333, 0, -0.196),
    ])
    if (j % 2) f.ell(polar(0.417, 0, -0.183), [0.025, 0.025, 0.018], cinnabar, 7, 4)
  }
  f.ell([0, 0.023, -0.204], [0.269, 0.279, 0.066], peacock, 13, 8)
  for (const d of pair) {
    const q = (x: number, y: number, z: number, w: number, h: number = w): Spline => [d * x, y, z, w, h]
    chase(
      f,
      [
        q(0.017, 0.032, -0.232, 0.082, 0.041),
        q(0.121, 0.098, -0.26, 0.112, 0.066),
        q(0.233, 0.067, -0.229, 0.079, 0.04),
        q(0.253, -0.034, -0.223, 0.014, 0.006),
      ],
      blackGold,
      8,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.031, 0.028, -0.303, 0.011),
        q(0.089, 0.04, -0.309, 0.048, 0.028),
        q(0.137, 0.062, -0.303, 0.046, 0.027),
        q(0.186, 0.111, -0.297, 0.009),
      ],
      gap,
      8,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.035, 0.017, -0.348, 0.003),
        q(0.089, 0.032, -0.34, 0.019, 0.014),
        q(0.143, 0.057, -0.33, 0.017, 0.013),
        q(0.177, 0.089, -0.316, 0.003),
      ],
      flame,
      7,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.016, 0.034, -0.327, 0.021, 0.021),
        q(0.093, 0.106, -0.312, 0.048, 0.042),
        q(0.213, 0.142, -0.271, 0.043, 0.041),
        q(0.271, 0.173, -0.233, 0.014, 0.016),
        q(0.283, 0.217, -0.207, 0.004),
      ],
      brass,
      8,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.022, 0.094, -0.319, 0.016),
        q(0.086, 0.166, -0.274, 0.039, 0.036),
        q(0.152, 0.189, -0.251, 0.033, 0.023),
        q(0.183, 0.261, -0.201, 0.024),
        q(0.13, 0.336, -0.18, 0.001),
      ],
      copper,
      8,
      2
    )
    line(
      f,
      gold,
      0.009,
      [
        [d * 0.061, 0.16, -0.321],
        [d * 0.142, 0.192, -0.276],
        [d * 0.166, 0.263, -0.229],
        [d * 0.133, 0.325, -0.199],
      ],
      2
    )
    f.pipe(
      [
        q(0.023, -0.022, -0.321, 0.024),
        q(0.117, -0.036, -0.313, 0.032),
        q(0.206, 0.004, -0.276, 0.029),
        q(0.216, 0.033, -0.274, 0.017),
        q(0.189, 0.057, -0.29, 0.001),
      ],
      bronze,
      8,
      2
    )
    f.pipe(
      [
        q(0.024, -0.047, -0.339, 0.028),
        q(0.099, -0.084, -0.334, 0.034),
        q(0.165, -0.044, -0.312, 0.026),
        q(0.221, -0.076, -0.251, 0.022),
        q(0.249, -0.159, -0.229, 0.004),
      ],
      brass,
      8,
      2,
      axisY
    )
    f.pipe(
      [q(0.138, -0.066, -0.306, 0.029), q(0.142, -0.127, -0.329, 0.021), q(0.11, -0.181, -0.34, 0.001)],
      gold,
      7,
      2
    )
    line(
      f,
      bronze,
      0.012,
      [
        [d * 0.033, -0.227, -0.268],
        [d * 0.149, -0.209, -0.247],
        [d * 0.18, -0.15, -0.261],
        [d * 0.153, -0.138, -0.272],
      ],
      2
    )
  }
  f.pipe(
    [
      [0, -0.087, -0.301, 0.043, 0.021],
      [0, -0.041, -0.35, 0.062, 0.051],
      [0, 0.043, -0.317, 0.026, 0.041],
      [0, 0.129, -0.277, 0.042, 0.021],
      [0, 0.214, -0.252, 0.011, 0.009],
    ],
    bronze,
    10,
    2
  )
  f.ell([0, 0.157, -0.311], [0.031, 0.047, 0.014], jade, 8, 5)
  for (const d of pair) {
    const x = 0.23 * d
    f.pipe(
      [
        [x, -0.483, 0.108, 0.05, 0.022],
        [x, -0.22, 0.141, 0.049, 0.021],
        [x, 0.221, 0.141, 0.049, 0.021],
        [x, 0.476, 0.108, 0.05, 0.022],
      ],
      blackGold,
      6,
      2
    )
    f.pipe(
      [
        [x * 0.32, -0.265, 0.112, 0.026],
        [x * 0.21, -0.162, 0.211, 0.032],
        [x * 0.16, 0.164, 0.211, 0.03],
        [x * 0.32, 0.243, 0.114, 0.024],
      ],
      bronze,
      6,
      2
    )
    for (const h of [-0.422, -0.215, 0.231, 0.433])
      f.ell([x, h, 0.153 - 0.064 * abs(h)], [0.018, 0.018, 0.023], brass, 6, 4)
  }
  f.ell([0, -0.092, -0.367], [0.064, 0.047, 0.052], brass, 10, 6)
}
function knocker(f: Forge) {
  ringXY(f, brass, 0, -0.136, 0, 0.128, 0.024, 20)
  ringXY(f, bronze, 0, -0.136, -0.019, 0.127, 0.007, 20)
  for (const a of [-0.89, 0.89, PI]) {
    f.ell([sin(a) * 0.129, cos(a) * 0.129 - 0.136, 0], [0.029, 0.031, 0.028], gold, 7, 5)
  }
}

// 运行时骨架

function jointed(root: T.Group, mat: T.Material, name: string, arm: boolean, d: number) {
  const upper = attach(root, mat, name + 'Upper', (f) => hinge(f, arm), arm ? 'Bicep' : 'Thigh')
  const lower = attach(root, mat, name + 'Lower', arm ? bracer : shin, arm ? 'Bracer' : 'Shin')
  const axis = new V(),
    pole = new V(),
    knee = new V(),
    target = new V()
  function aim(bone: T.Object3D, from: T.Vector3, to: T.Vector3, rest: number) {
    target.subVectors(to, from)
    bone.position.copy(from)
    bone.scale.y = max(0.001, target.length() / rest)
    bone.quaternion.setFromUnitVectors(dn, target.normalize())
  }
  return (from: T.Vector3, to: T.Vector3) => {
    axis.subVectors(to, from)
    const dist = max(0.001, axis.length())
    axis.divideScalar(dist)
    const l = arm ? 0.586 : 0.551,
      k = arm ? 0.562 : 0.589
    const gain = max(1, dist / (l + k - 0.01))
    const u = (dist + ((l * l - k * k) * gain * gain) / dist) * 0.5
    const v = sqrt(max(0.0002, (l * gain) ** 2 - u ** 2))
    if (arm) pole.set(0.565 * d, -0.62, 1)
    else pole.set(0.13 * d, 0, -1)
    pole.addScaledVector(axis, -axis.dot(pole)).normalize()
    knee.copy(from).addScaledVector(axis, u).addScaledVector(pole, v)
    aim(upper, from, knee, arm ? 0.582 : 0.532)
    aim(lower, knee, to, arm ? 0.537 : 0.535)
  }
}
function smithSide(root: T.Group, chest: T.Group, mat: T.Material, d: number) {
  const id = d === 1 ? 'Shield' : 'Hammer',
    shield = d === 1
  const arm = jointed(root, mat, id + 'Arm', true, d),
    leg = jointed(root, mat, id + 'Leg', false, d)
  const foot = attach(root, mat, id + 'Boot', boot, 'Boot')
  const shoulder = attach(chest, mat, id + 'Shoulder', spaulder, 'Shoulder')
  shoulder.position.set(d * 0.71, 0.793, 0.016)
  const hand = group(root)
  attach(hand, mat, id + 'Fist', fist, 'Fist')
  const tool = attach(hand, mat, id, shield ? shieldMesh : hammerMesh)
  if (shield) tool.position.set(0, 0, -0.219)
  const ring = shield ? attach(tool, mat, 'ShieldKnocker', knocker) : undefined
  ring?.position.set(0, -0.092, -0.39)
  const socket = new V(),
    hip = new V()
  return {
    d,
    foot(y: number, step: number, lift: number, bank: number) {
      hip.set(d * 0.313, y, 0)
      // 主渲染器在受击时会倾斜外层根节点，鞋底反向补偿以免后脚嵌入地面。
      const tilt = root.rotation.x,
        z = d * 0.146 + step
      foot.position.set(d * 0.448, (0.142 + lift + z * sin(tilt)) / cos(tilt), z)
      foot.rotation.set(-0.66 * lift - tilt, -d * 0.183, 0)
      leg(hip, foot.position)
      shoulder.rotation.z = bank * d
    },
    hand(x: number, y: number, z: number, pitch: number, yaw: number, roll: number, contact: number) {
      socket.copy(shoulder.position).applyMatrix4(chest.matrix)
      hand.rotation.set(pitch, yaw, roll, 'YXZ')
      if (ring) ring.rotation.x = contact
      if (!shield && contact > 0) {
        // 旋转中的锤面以实际八角边缘的最低点贴地，随后短促回弹。
        const a = cos(pitch) * sin(roll),
          b = cos(pitch) * cos(roll),
          c = -sin(pitch)
        let support = 0
        for (let j = 0; j < 8; j++) {
          const t = (j * PI) / 4
          support = max(support, 0.513 * b + 1.081 * c - 0.365 * sin(t) * a - 0.349 * cos(t) * c)
        }
        y += (support + 0.005 - y) * contact
      }
      hand.position.set(x, y, z)
      arm(socket, hand.position)
    },
  }
}

export function makeSmith() {
  const root = new T.Group(),
    chest = group(root),
    { mat, state } = beastMaterial()
  root.name = 'FurnaceMarshal'
  attach(chest, mat, 'LamellarHarness', breast)
  const engine = attach(chest, mat, 'FurnaceWheel', coreLock)
  engine.position.set(0, 0.63, -0.62)
  const skirt = attach(root, mat, 'WaistPlates', faulds)
  const head = group(chest, 0, 1.257, -0.109)
  head.scale.set(0.914, 0.952, 0.942)
  attach(head, mat, 'GuardianMask', helm)
  const crest = attach(head, mat, 'SilkPlume', plume)
  crest.position.y = 0.468
  const right = smithSide(root, chest, mat, -1),
    left = smithSide(root, chest, mat, 1)
  let gait = 0
  function update(e: Enemy, u: number, dt = 0) {
    const a = e.state,
      t = e.timed || 0,
      walk = saturate(e.speed / 2.65)
    gait = (gait + min(0.06, dt) * walk * 1.719) % 1
    const cast = a === 'crush' || a === 'sweep' || a === 'pounce'
    const crush = a === 'crush',
      sweep = a === 'sweep',
      rush = a === 'pounce'
    const heat = cast ? bell(0, 0.437, 0.783, t) : 0
    const prep = cast ? bell(0, 0.338, 0.591, t) : 0
    const windUp = crush ? step(0.018, 0.337, t) * (1 - step(0.493, 0.643, t)) : 0
    const slam = crush ? step(0.447, 0.647, t) * (1 - step(0.75, 0.992, t)) : 0
    const stamp = crush ? step(0.598, 0.65, t) * (1 - step(0.665, 0.715, t)) : 0
    const rebound = crush ? bell(0.663, 0.717, 0.833, t) : 0
    const swing = sweep ? step(0.399, 0.649, t) * (1 - step(0.686, 0.95, t)) : 0
    const wide = sweep ? bell(0.611, 0.747, 0.986, t) : 0
    const aim = sweep ? step(0.054, 0.288, t) * (1 - step(0.446, 0.633, t)) : 0
    const lunge = rush ? bell(0.293, 0.651, 0.952, t) : 0
    const impact = cast ? bell(0.6, 0.687, 0.821, t) : 0
    const flare = cast ? bell(0.324, 0.585, 0.738, t) : 0
    const dazed = a === 'stagger' ? step(0.005, 0.13, t) * (1 - step(0.817, 0.997, t)) : 0
    const staggerFall = a === 'stagger' ? bell(0.019, 0.173, 0.364, t) : 0
    const recovery = a === 'stagger' ? bell(0.765, 0.901, 0.989, t) : 0
    const hit = recoil(e) * (1 - 0.79 * stamp),
      stop = abs(hit)
    const flinch = stop * (a === 'hit' ? 1 : 0.59)
    const stun = dazed + (!e.alive ? 0.56 : 0)
    const weight = saturate((e.flash || 0) * 7),
      breath = sin(u * 1.911)
    const pelvis =
      1.257 -
      0.092 * prep -
      0.147 * impact -
      0.183 * slam -
      0.083 * lunge -
      0.276 * stun -
      0.023 * flinch -
      0.042 * staggerFall +
      0.044 * recovery +
      walk * 0.051 * abs(sin(TAU * gait))
    chest.position.set(
      -0.09 * windUp + 0.065 * swing + 0.043 * hit,
      pelvis + 0.013 * breath,
      0.103 * prep - 0.302 * slam - 0.284 * lunge - 0.154 * swing + 0.109 * flinch
    )
    chest.rotation.set(
      0.019 * breath +
        0.082 * prep +
        0.136 * windUp -
        0.41 * slam -
        0.181 * lunge -
        0.082 * swing -
        0.514 * stun +
        0.034 * rebound -
        0.077 * staggerFall +
        0.216 * flinch -
        0.064 * impact,
      0.106 * walk * cos(TAU * gait) +
        0.62 * aim -
        0.312 * swing -
        0.708 * wide -
        0.29 * lunge -
        0.209 * slam +
        0.161 * hit +
        0.184 * windUp,
      -0.044 * walk * cos(TAU * gait) - 0.073 * aim - 0.109 * slam + 0.082 * wide + 0.145 * stun - 0.096 * hit,
      'YXZ'
    )
    chest.updateMatrix()
    engine.rotation.z =
      u * 0.677 + (cast ? TAU * step(0.117, 0.712, t) : 0) + 0.816 * heat - 0.293 * impact + 0.338 * hit
    skirt.position.y = pelvis + 0.021
    skirt.rotation.set(-0.079 * impact - 0.066 * stun, 0.317 * chest.rotation.y, 0.038 * hit)
    head.rotation.set(
      -0.14 + 0.024 * breath - 0.136 * windUp + 0.204 * slam + 0.21 * flinch - 0.143 * dazed + 0.194 * recovery,
      -0.764 * chest.rotation.y + 0.132 * hit,
      0.084 * stun - 0.119 * hit
    )
    crest.rotation.x =
      0.067 * sin(3.11 * u) +
      0.37 * windUp -
      0.451 * impact +
      0.158 * rebound +
      0.072 * walk * sin(TAU * gait) -
      0.341 * flinch -
      0.18 * staggerFall
    crest.rotation.y = -0.269 * chest.rotation.y + 0.066 * cos(u * 2.31) + 0.241 * hit
    crest.rotation.z = 0.131 * hit + 0.082 * wide
    for (const side of [right, left]) {
      const ph = (gait + (side.d > 0 ? 0.5 : 0)) % 1,
        ret = max(0, (ph - 0.575) / 0.425)
      const advance = ph < 0.575 ? ph / 0.575 : 1 - step(0, 1, ret)
      const footStep =
        (advance - 0.5) * 0.894 * walk +
        (side.d < 0 ? -0.276 * (slam + lunge + swing) : 0.142 * prep) +
        0.129 * stun
      const lift =
        0.201 * walk * sin(ret * PI) + 0.182 * bell(0.21, 0.424, 0.595, t) * (cast && side.d < 0 ? 1 : 0)
      side.foot(
        pelvis,
        footStep,
        lift,
        (side.d === -1 ? 0.407 * windUp + 0.172 * aim - 0.092 * slam : 0.093 * lunge) +
          0.112 * flinch -
          0.094 * stun
      )
    }
    const march = 0.163 * walk * cos(TAU * gait)
    right.hand(
      -1.017 -
        0.473 * aim +
        0.741 * slam +
        0.74 * swing +
        0.609 * wide +
        0.456 * lunge +
        0.077 * windUp -
        0.087 * flinch,
      1.252 +
        0.027 * breath +
        0.114 * prep +
        1.649 * windUp -
        0.4 * slam +
        0.331 * aim +
        0.127 * swing +
        0.059 * lunge -
        0.267 * stun +
        0.107 * flinch +
        0.075 * rebound,
      -0.354 +
        0.607 * aim +
        0.171 * prep -
        0.26 * windUp -
        0.894 * slam -
        0.883 * swing -
        0.338 * wide -
        1.058 * lunge -
        0.26 * stun +
        march +
        0.093 * flinch,
      -0.21 +
        0.28 * prep +
        1.619 * windUp +
        0.019 * slam +
        0.255 * swing +
        0.136 * wide +
        0.118 * lunge +
        0.153 * flinch -
        0.121 * stun +
        0.02 * rebound,
      0.235 + 1.093 * aim - 0.531 * swing - 1.147 * wide - 0.439 * lunge - 0.08 * slam + 0.101 * hit,
      -0.116 + 0.185 * windUp + 0.109 * slam - 1.174 * swing - 1.178 * wide - 0.212 * aim + 0.108 * hit,
      stamp
    )
    left.hand(
      0.951 +
        0.152 * windUp +
        0.146 * slam +
        0.529 * wide +
        0.296 * swing -
        0.236 * prep -
        0.33 * lunge +
        0.132 * hit,
      1.402 +
        0.023 * breath +
        0.135 * prep +
        0.266 * lunge -
        0.297 * stun -
        0.245 * slam -
        0.089 * wide +
        0.122 * flinch,
      -0.67 -
        0.245 * prep -
        0.46 * lunge +
        0.24 * windUp +
        0.335 * slam +
        0.396 * swing +
        0.42 * wide -
        march +
        0.213 * flinch,
      0.1 - 0.193 * lunge - 0.183 * prep - 0.406 * stun + 0.238 * flinch,
      -0.173 - 0.544 * wide - 0.423 * swing - 0.38 * slam + 0.114 * lunge - 0.163 * hit,
      0.047 + 0.04 * breath + 0.084 * prep - 0.23 * stun + 0.192 * hit,
      0.126 +
        0.087 * cos(u * 3.98) +
        0.092 * walk +
        0.32 * swing +
        0.532 * impact +
        0.477 * stop +
        0.219 * staggerFall
    )
    state.set(
      weight * 0.652,
      0.225 + 1.17 * heat + 2.896 * flare + 1.557 * impact + 0.261 * dazed,
      0,
      0.881 + 0.171 * sin(u * 3.876) + 1.46 * heat + 0.634 * stun + 1.32 * flare
    )
  }
  return { root, update }
}

// 灯妖

function lotusCage(f: Forge) {
  const arc = PI / 4
  const radius = (u: number) => 0.54 - 0.093 * u * u - 0.049 * u ** 6
  // 转角骨条比绢面凸出，八面有独立的折射亮边，花心和竖骨错开。
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * arc,
      sa = sin(a),
      ca = cos(a)
    const axis = (y: number, r: number): XYZ => [r * sa, y, r * ca]
    f.strip(
      15,
      7,
      (j, k) => {
        const u = (j - 7) / 7,
          v = k / 6,
          b = a + v * arc
        const r = radius(u) * (1 - 0.042 * sin(PI * v))
        f.pt(r * sin(b), 0.445 * u, r * cos(b), lampSilk, (0.43 + 0.62 * sin(PI * v) ** 0.53) * (1 - 0.54 * u * u))
        mapPoint(f, (6 + v * 499) / 1536, 0.505 - 0.492 * u, -1)
      },
      false
    )
    const ribs: Spline[] = [],
      rim: XYZ[] = []
    for (let j = -7; j <= 7; j++) {
      const u = j / 7,
        r = radius(u)
      ribs.push([...axis(0.445 * u, r + 0.002), 0.018 + 0.011 * u ** 4, 0.023 + 0.009 * u ** 4])
      rim.push(axis(0.446 * u, r + 0.023))
    }
    f.pipe(ribs, cinnabar, 6, 1, [ca, 0, -sa])
    line(f, brass, 0.0068, rim, 1, 4)
    for (const d of pair) {
      const b = 0.409 * d
      f.ell(axis(b, 0.456), [0.026, 0.038, 0.024], gold, 6, 4)
      f.pipe(
        [
          [...axis(b, 0.427), 0.043, 0.028],
          [...axis(0.358 * d, 0.478), 0.037, 0.018],
          [...axis(0.298 * d, 0.514), 0.009, 0.012],
        ],
        bronze,
        6,
        1,
        [ca, 0, -sa]
      )
    }
    // 屋顶与底座八道瓦脊，高处收出起翘的檐角。
    f.pipe(
      [
        [...axis(0.644, 0.072), 0.017],
        [...axis(0.561, 0.327), 0.023],
        [...axis(0.538, 0.502), 0.019],
        [...axis(0.569, 0.604), 0.014],
        [...axis(0.632, 0.647), 0.001],
      ],
      brass,
      6,
      2
    )
    f.pipe(
      [
        [...axis(-0.603, 0.057), 0.014],
        [...axis(-0.549, 0.186), 0.016],
        [...axis(-0.504, 0.407), 0.022],
        [...axis(-0.472, 0.559), 0.003],
      ],
      brass,
      6,
      2
    )
    {
      const wing: Spline[] = []
      for (let j = 0; j <= 7; j++) {
        const h = j / 7,
          b = a + arc * h,
          r = 0.505 + 0.061 * (2 * h - 1) ** 4
        wing.push([sin(b) * r, 0.519 + 0.027 * (2 * h - 1) ** 2, cos(b) * r, 0.014])
      }
      f.pipe(wing, gold, 5, 1)
      for (const q of wing) q[1] -= 0.019
      f.pipe(wing, blackGold, 4)
    }
  }
  f.lathe(
    [
      [0.399, 0.375],
      [0.417, 0.456, 0.73],
      [0.444, 0.476],
      [0.502, 0.475],
      [0.516, 0.554, 0.625],
      [0.528, 0.517],
      [0.55, 0.338],
      [0.628, 0.132],
      [0.64, 0.065],
      [0.642, 0.002],
    ],
    peacock,
    32
  )
  brocade(
    f,
    [
      [0.427, 0.478, 0.478],
      [0.465, 0.48, 0.48],
      [0.499, 0.478, 0.478],
    ],
    blue,
    40,
    2,
    747,
    591
  )
  for (const [y, r, w] of [
    [0.414, 0.46, 0.022],
    [0.508, 0.475, 0.02],
    [0.554, 0.316, 0.009],
    [0.593, 0.229, 0.008],
    [0.629, 0.117, 0.016],
  ])
    f.ring(y, 0, 0, r, w, brass, 24, 5)
  f.lathe(
    [
      [-0.63, 0.005],
      [-0.616, 0.113],
      [-0.558, 0.198],
      [-0.527, 0.358],
      [-0.498, 0.456],
      [-0.474, 0.478],
      [-0.439, 0.482],
      [-0.411, 0.456],
      [-0.399, 0.32],
    ],
    blackGold,
    32
  )
  brocade(
    f,
    [
      [-0.502, 0.457, 0.457],
      [-0.468, 0.489, 0.489],
      [-0.431, 0.485, 0.485],
    ],
    ink,
    40,
    2,
    1851,
    1657
  )
  f.ring(-0.428, 0, 0, 0.472, 0.022, brass, 24)
  f.ring(-0.505, 0, 0, 0.445, 0.018, brass, 24)
  f.ring(-0.549, 0, 0, 0.247, 0.018, bronze, 20)
  ringXY(f, bronze, 0, 0.737, 0, 0.134, 0.022, 20)
  ringXY(f, gold, 0, 0.737, -0.016, 0.132, 0.007, 18)
  f.ell([0, 0.621, 0], [0.092, 0.088, 0.082], brass, 10, 6)
  f.ell([0, 0.862, 0], [0.041, 0.051, 0.042], bronze, 8, 5)
}
function censer(f: Forge) {
  // 正面采用兽面铜衔环。炭火藏在高低两层面甲之间，狭长的眼缝显出炉光。
  for (const d of pair) {
    const q = (x: number, y: number, z: number, r: number, h: number = r): Spline => [d * x, y, z, r, h]
    const curl = (p: P, w: number, pts: XYZ[]) =>
      line(
        f,
        p,
        w,
        pts.map(([x, y, z]) => [x * d, y, z]),
        2
      )
    f.pipe(
      [
        q(0.015, 0.042, -0.541, 0.131, 0.039),
        q(0.157, 0.061, -0.513, 0.159, 0.056),
        q(0.283, 0.093, -0.445, 0.149, 0.055),
        q(0.41, 0.159, -0.312, 0.082, 0.066),
        q(0.458, 0.214, -0.216, 0.017),
      ],
      peacock,
      10,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.036, 0.031, -0.602, 0.029),
        q(0.096, 0.028, -0.594, 0.058, 0.016),
        q(0.177, 0.054, -0.57, 0.066, 0.024),
        q(0.267, 0.123, -0.525, 0.018),
      ],
      gap,
      8,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.045, 0.013, -0.621, 0.001),
        q(0.096, 0.016, -0.618, 0.021, 0.012),
        q(0.169, 0.052, -0.592, 0.024, 0.014),
        q(0.244, 0.099, -0.553, 0.001),
      ],
      ember,
      8,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.003, 0.056, -0.62, 0.043, 0.03),
        q(0.108, 0.109, -0.584, 0.065, 0.059),
        q(0.242, 0.158, -0.506, 0.064, 0.049),
        q(0.355, 0.175, -0.404, 0.038, 0.037),
        q(0.468, 0.241, -0.288, 0.024),
        q(0.506, 0.318, -0.264, 0.002),
      ],
      bronze,
      9,
      2,
      axisY
    )
    curl(gold, 0.012, [
      [0.021, 0.031, -0.658],
      [0.124, 0.086, -0.636],
      [0.252, 0.139, -0.545],
      [0.393, 0.186, -0.399],
      [0.468, 0.251, -0.307],
    ])
    curl(brass, 0.017, [
      [0.04, 0.119, -0.614],
      [0.117, 0.203, -0.569],
      [0.24, 0.241, -0.465],
      [0.35, 0.231, -0.397],
      [0.373, 0.201, -0.365],
      [0.302, 0.205, -0.424],
    ])
    curl(brass, 0.009, [
      [0.222, 0.143, -0.572],
      [0.299, 0.155, -0.518],
      [0.36, 0.187, -0.433],
      [0.411, 0.209, -0.367],
      [0.402, 0.231, -0.381],
    ])
    curl(gold, 0.008, [
      [0.208, -0.031, -0.618],
      [0.276, -0.064, -0.559],
      [0.348, -0.059, -0.483],
      [0.39, -0.013, -0.437],
      [0.408, 0.075, -0.396],
      [0.44, 0.156, -0.336],
    ])
    f.ell([d * 0.342, 0.092, -0.474], [0.025, 0.029, 0.016], brass, 7, 5)
    f.ell([d * 0.344, 0.092, -0.49], [0.013, 0.014, 0.011], dark, 6, 4)
    // 两道层叠兽角，尖细的外檐保留宫灯轮廓。
    f.pipe(
      [
        q(0.031, 0.092, -0.609, 0.012, 0.016),
        q(0.117, 0.187, -0.558, 0.046, 0.044),
        q(0.208, 0.26, -0.453, 0.043, 0.04),
        q(0.212, 0.343, -0.383, 0.031),
        q(0.157, 0.396, -0.381, 0.017),
        q(0.164, 0.459, -0.462, 0.001),
      ],
      copper,
      7,
      2
    )
    curl(brass, 0.011, [
      [0.022, 0.103, -0.619],
      [0.098, 0.197, -0.609],
      [0.191, 0.278, -0.489],
      [0.197, 0.33, -0.424],
      [0.161, 0.385, -0.405],
    ])
    f.pipe(
      [
        q(0.074, -0.009, -0.594, 0.021),
        q(0.17, -0.015, -0.566, 0.037),
        q(0.239, 0.008, -0.543, 0.043),
        q(0.314, 0.069, -0.465, 0.048, 0.043),
        q(0.359, 0.118, -0.411, 0.008),
      ],
      copper,
      8,
      2,
      axisY
    )
    curl(gold, 0.01, [
      [0.079, 0.002, -0.61],
      [0.161, 0.006, -0.597],
      [0.25, 0.039, -0.568],
      [0.344, 0.115, -0.449],
    ])
    f.pipe(
      [
        q(0.079, -0.021, -0.616, 0.031),
        q(0.148, -0.058, -0.601, 0.056, 0.039),
        q(0.283, -0.047, -0.502, 0.055, 0.052),
        q(0.403, -0.014, -0.371, 0.03),
        q(0.463, 0.085, -0.269, 0.003),
      ],
      peacock,
      7,
      2,
      axisY
    )
    curl(brass, 0.017, [
      [0.105, -0.056, -0.636],
      [0.19, -0.092, -0.605],
      [0.321, -0.069, -0.481],
      [0.338, 0.005, -0.461],
      [0.289, 0.01, -0.51],
      [0.287, -0.018, -0.518],
    ])
    f.pipe(
      [
        q(0.171, -0.067, -0.605, 0.036, 0.029),
        q(0.181, -0.14, -0.584, 0.028, 0.026),
        q(0.218, -0.204, -0.558, 0.018, 0.013),
        q(0.249, -0.216, -0.523, 0.001),
      ],
      brass,
      8,
      2
    )
    f.ell([d * 0.26, -0.028, -0.548], [0.022, 0.024, 0.019], gold, 7, 4)
    curl(bronze, 0.019, [
      [0.064, -0.278, -0.577],
      [0.139, -0.264, -0.539],
      [0.168, -0.225, -0.518],
      [0.195, -0.265, -0.468],
      [0.146, -0.32, -0.459],
      [0.041, -0.364, -0.484],
    ])
  }
  f.pipe(
    [
      [0, -0.066, -0.59, 0.052, 0.048],
      [0, -0.018, -0.627, 0.078, 0.042],
      [0, 0.064, -0.608, 0.041, 0.067],
      [0, 0.186, -0.541, 0.054, 0.038],
      [0, 0.266, -0.509, 0.026, 0.037],
      [0, 0.357, -0.461, 0.004, 0.005],
    ],
    bronze,
    9,
    2
  )
  line(
    f,
    gold,
    0.012,
    [
      [0, -0.016, -0.681],
      [0, 0.069, -0.676],
      [0, 0.177, -0.589],
      [0, 0.247, -0.558],
    ],
    2
  )
  f.ell([0, 0.192, -0.579], [0.045, 0.065, 0.029], blackGold, 10, 7)
  f.ell([0, 0.193, -0.605], [0.026, 0.046, 0.015], flame, 10, 6)
  // 火珠、孔道和唇沿在同一轴线上，和活动的透雕轮重合。
  f.ell([0, -0.179, -0.546], [0.166, 0.174, 0.073], dark, 14, 9)
  ringXY(f, bronze, 0, -0.178, -0.586, 0.139, 0.019, 22)
  ringXY(f, gold, 0, -0.178, -0.604, 0.123, 0.008, 20)
  f.ell([0, -0.178, -0.604], [0.105, 0.105, 0.041], flame, 13, 7)
  f.ell([0, -0.178, -0.636], [0.054, 0.054, 0.022], ember, 10, 6)
}
function flarePetal(f: Forge) {
  // 横向飞檐有展开机构，蓄势时外翻，中心轴保持在灯架内。
  const from = (pts: XYZ[], p: P, w: number) => line(f, p, w, pts, 2)
  f.pipe(
    [
      [-0.058, -0.021, -0.051, 0.064, 0.045],
      [0.046, -0.052, 0.036, 0.079, 0.043],
      [0.144, -0.028, 0.067, 0.067, 0.038],
      [0.222, 0.066, 0.094, 0.048, 0.033],
      [0.218, 0.177, 0.162, 0.026, 0.019],
      [0.257, 0.302, 0.242, 0.001],
    ],
    peacock,
    8,
    3,
    axisY
  )
  from(
    [
      [0, -0.094, -0.061],
      [0.083, -0.124, 0.013],
      [0.182, -0.08, 0.048],
      [0.243, 0.035, 0.072],
      [0.246, 0.192, 0.152],
      [0.26, 0.27, 0.228],
    ],
    brass,
    0.016
  )
  f.pipe(
    [
      [-0.021, 0.024, -0.031, 0.029],
      [0.088, 0.021, 0.018, 0.021],
      [0.205, 0.107, 0.083, 0.024],
      [0.221, 0.221, 0.153, 0.011],
      [0.267, 0.302, 0.251, 0.001],
    ],
    gold,
    6,
    2
  )
  from(
    [
      [0.016, -0.019, -0.014],
      [0.067, 0.093, 0.001],
      [0.172, 0.122, 0.057],
      [0.208, 0.073, 0.071],
      [0.153, 0.044, 0.023],
      [0.131, 0.073, 0.014],
    ],
    copper,
    0.019
  )
  from(
    [
      [-0.018, -0.054, -0.047],
      [0.078, -0.193, 0.046],
      [0.159, -0.164, 0.081],
      [0.262, -0.038, 0.116],
      [0.334, 0.134, 0.212],
    ],
    brass,
    0.013
  )
  f.pipe(
    [
      [0.185, -0.114, 0.091, 0.023],
      [0.312, 0.061, 0.172, 0.037],
      [0.361, 0.181, 0.246, 0.009],
      [0.387, 0.233, 0.271, 0.001],
    ],
    cinnabar,
    7,
    2
  )
  ringXY(f, brass, 0, 0, -0.053, 0.061, 0.011, 11)
  f.ell([0, 0, -0.057], [0.045, 0.044, 0.027], jade, 9, 5)
  f.ell([0.139, 0.076, 0.014], [0.028, 0.029, 0.017], amber, 7, 5)
}
function knot(f: Forge, x: number, fall: number, w: number) {
  const y = -0.009
  f.ell([x, y, 0], [w * 0.66, w * 0.87, w * 0.62], brass, 8, 5)
  f.ell([x, y - 0.051, 0], [w * 0.56, w * 0.73, w * 0.55], jade, 7, 5)
  f.ring(y - 0.083, x, 0, w * 0.49, w * 0.14, gold, 9, 4)
  for (let i = 0; i < 16; i++) {
    const a = (TAU * i) / 16,
      loose = i % 4 === 2
    const strand: Spline[] = []
    for (let j = 0; j <= 5; j++) {
      const v = j / 5,
        r = w * (0.265 + v * 0.72 + sin(PI * v) * 0.172 + (loose ? 0.329 : 0) * v * v),
        t = a + 0.406 * v + 0.237 * sin(6 * v + 0.3 * a)
      const width = (loose ? 0.111 : 0.219) * (j === 5 ? 0.15 : 1)
      strand.push([
        x + r * sin(t) + x * v * 0.162,
        y - 0.084 - v * (fall - 0.072 + 0.036 * sin(a * 5)),
        r * cos(t) + v * v * 0.081,
        w * width,
        w * width,
        j === 5 ? 0.411 : 1,
      ])
    }
    const first = f.cut.length
    f.pipe(strand, i % 4 === 2 ? braid : i % 3 ? red : silk, 4)
    for (let k = first; k < f.cut.length; k += 3) {
      f.cut[k] *= 0.74
      f.cut[k + 1] *= 1.5
      f.cut[k + 2] = 5
    }
  }
}
export function makeLantern() {
  const root = new T.Group(),
    body = group(root),
    { mat, state } = paintedMaterial()
  root.name = 'EmberLantern'
  attach(body, mat, 'Lantern', (f) => {
    lotusCage(f)
    censer(f)
  })
  const vanes = pair.map((d) => {
    const piece = attach(body, mat, 'SilkFinial' + d, flarePetal, 'SilkFinial')
    piece.position.set(0.439 * d, -0.007, -0.303)
    piece.scale.x = d
    return piece
  })
  const iris = attach(body, mat, 'BrazierIris', (f) => {
    ringXY(f, brass, 0, 0, 0, 0.105, 0.009, 18)
    for (let j = 0; j < 6; j++) {
      const a = (j * TAU) / 6
      const pt = (u: number, r: number, z: number, w: number, h: number): Spline => [
        r * cos(u + a),
        r * sin(u + a),
        z,
        w,
        h,
      ]
      f.pipe(
        [
          pt(0.17, 0.106, 0, 0.024, 0.012),
          pt(0.05, 0.071, -0.011, 0.024, 0.014),
          pt(0.25, 0.038, -0.018, 0.007, 0.01),
          pt(0.616, 0.033, -0.018, 0.001, 0.001),
        ],
        blackGold,
        6,
        2,
        axisZ
      )
      f.ell([0.101 * cos(a), 0.101 * sin(a), -0.007], [0.012, 0.012, 0.013], gold, 5, 4)
    }
  })
  iris.position.set(0, -0.178, -0.643)
  const fringe = attach(body, mat, 'Tassels', (f) => {
    for (const d of pair) knot(f, 0.217 * d, 0.29, 0.04)
  })
  fringe.position.y = -0.54
  const lotus = attach(body, mat, 'Kindle', (f) => {
    for (let j = 0; j < 6; j++) {
      const a = (j * TAU) / 6,
        at = (u: number, r: number, z: number): XYZ => [r * cos(u + a), r * sin(u + a), z]
      f.pipe(
        [
          [...at(0, 0.106, 0.006), 0.011],
          [...at(0.143, 0.157, 0.009), 0.009],
          [...at(0.469, 0.196, 0.037), 0.003],
          [...at(0.706, 0.181, 0.055), 0.001],
        ],
        flame,
        5,
        2
      )
      f.ell(at(0.014, 0.129, 0.002), [0.011, 0.011, 0.014], ember, 6, 4)
    }
    f.ell([0, 0, -0.021], [0.056, 0.056, 0.059], ember, 12, 8)
  })
  lotus.position.set(0, -0.178, -0.668)
  const braid = attach(body, mat, 'ThunderKnot', (f) => knot(f, 0, 0.421, 0.062))
  braid.position.y = -0.611
  function update(e: Enemy, u: number) {
    const t = e.timed,
      k = u * 2.733 + e.idx * 0.687,
      cast = e.state === 'fire'
    const charge = cast ? bell(0, 0.48, 0.676, t) : 0,
      thrust = cast ? bell(0.509, 0.65, 0.741, t) : 0
    const brake = cast ? bell(0.661, 0.77, 0.972, t) : 0,
      hit = recoil(e),
      stop = abs(hit)
    const open = cast ? bell(0.098, 0.509, 0.822, t) : 0,
      run = saturate(e.speed / 3.42)
    const swing = (1 - thrust) * (1 - 0.55 * charge)
    body.position.y =
      1.399 + 0.131 * sin(k) * swing + 0.234 * charge - 0.104 * thrust + 0.078 * brake + 0.099 * stop
    body.position.z = 0.154 * charge - 0.195 * thrust + 0.147 * brake + 0.186 * stop
    body.rotation.set(
      0.038 +
        0.075 * cos(k) * swing +
        0.239 * charge -
        0.247 * thrust +
        0.178 * brake -
        0.137 * run +
        0.172 * stop,
      0.087 * sin(k * 0.66) * swing + 0.364 * hit,
      0.088 * sin(k * 1.31) + 0.415 * hit + 0.065 * sin(k * 3.5) * charge
    )
    for (let j = 0; j < 2; j++) {
      const d = pair[j]
      vanes[j].rotation.set(
        -0.11 * charge + 0.081 * thrust,
        -d * (0.04 + 0.24 * open - 0.106 * brake),
        d * (-0.094 + 0.661 * open - 0.225 * brake + 0.41 * d * hit)
      )
    }
    iris.rotation.z = u * 0.71 + (cast ? TAU * 2 * step(0.028, 0.918, t) : 0) + 0.673 * hit
    const aperture = 1 + 0.334 * open + 0.184 * thrust
    iris.scale.set(aperture, aperture, 1)
    lotus.visible = open > 0.014
    if (lotus.visible) {
      lotus.scale.setScalar(0.001 + 0.964 * open + 0.501 * thrust)
      lotus.rotation.z = -iris.rotation.z * 0.574
      lotus.position.z = -0.658 - 0.091 * thrust
    }
    fringe.rotation.set(
      0.168 * sin(k * 0.941) - 0.246 * thrust + 0.288 * brake - 0.401 * run,
      0.227 * hit,
      0.231 * cos(k * 0.819) - 0.179 * charge - 0.49 * hit
    )
    braid.rotation.set(
      0.201 * sin(k * 0.931 - 0.38) - 0.291 * thrust + 0.516 * brake - 0.447 * run,
      0.45 * hit,
      0.152 * cos(k * 0.819 - 0.57) - 0.204 * charge - 0.59 * hit
    )
    state.set(
      saturate(e.flash * 7) * 0.79,
      0,
      0,
      0.929 + 0.119 * sin(k) + 1.82 * charge + 2.79 * thrust + 0.26 * brake
    )
  }
  return { root, update }
}
// 风筝由九扇相连的纸羽组成，第四根横向竹骨作为翼尖的转轴。
// 折翼只沿这个轴旋转，接缝上的顶点始终重叠，避免俯冲时裂出漏光的缝。
const elbowU = 4 / 9
const span = 1.479
const wingY = (u: number) => 0.19 * u + 0.085 * sin(PI * u)
function sail(u: number, v: number, offset = 0, edge = 0): XYZ {
  const tip = step(0.612, 1, v),
    arch = sin(PI * u),
    seam = min(1, abs(u - elbowU) * 5)
  const x = u * span - 0.057 * v * arch * seam - 0.134 * tip * edge * u
  const y = wingY(u) + seam * (0.052 * sin(PI * v) - (0.056 + 0.089 * u) * v + 0.047 * edge * tip) + offset
  const z =
    -0.361 -
    0.185 * arch +
    0.248 * u * u +
    (0.652 + 0.509 * arch - 0.256 * u) * v +
    tip * (0.174 * edge - 0.064) +
    (1 - step(0, 0.561, u)) * (0.141 - 0.47 * v)
  return [x, y, z]
}
function wingJoint(f: Forge, tip: boolean) {
  const lo = tip ? 4 : 0,
    hi = tip ? 9 : 4
  const shift = tip ? span * elbowU : 0,
    rise = tip ? wingY(elbowU) : 0
  const xy = (u: number, v: number, h = 0, edge = 0): XYZ => {
    const [x, y, z] = sail(u, v, h, edge)
    return [x - shift, y - rise, z]
  }
  for (let i = lo; i < hi; i++) {
    const rows = [0, 0.139, 0.236, 0.333, 0.42, 0.513, 0.61, 0.73, 0.827, 0.92, 1]
    for (const d of pair) {
      f.strip(
        rows.length,
        7,
        (j, k) => {
          const v = rows[j],
            q = k / 6,
            u = (i + q) / 9,
            r = sin(PI * q) ** 0.86
          const pt = xy(u, v, (0.0041 + 0.015 * sin(PI * v) * r) * d, r)
          f.pt(...pt, paper, (d === 1 ? 1 : 0.911) * (0.806 + 0.18 * r))
          mapPoint(f, (518 + 1011 * u) / 1536, 0.004 + v * 0.991, -1)
        },
        false,
        d === 1
      )
    }
    // 竹肋压在翼面，两端金箍扣紧绢边。
    const rib = (v: number, h: number) => xy(i / 9, v, h)
    for (const d of pair) {
      const points: XYZ[] = [0, 0.139, 0.333, 0.516, 0.673, 0.826, 0.942, 1].map((v) => rib(v, d * 0.005))
      line(f, d === 1 ? bronze : blackGold, 0.008, points, 1, 4)
    }
    f.pipe(
      [
        [...rib(0.112, 0.011), 0.013],
        [...rib(0.298, 0.013), 0.011],
        [...rib(0.459, 0.014), 0.003],
      ],
      brass,
      5,
      1
    )
    const u = (i + 0.5) / 9
    f.pipe(
      [
        [...xy(u, 0.81, 0.019, 1), 0.016, 0.008],
        [...xy(u, 0.898, 0.023, 1), 0.014, 0.007],
        [...xy(u, 1, 0.006, 1), 0.005, 0.004],
        [...xy(u, 1.043, 0.001, 0.92), 0.001, 0.001],
      ],
      gold,
      6,
      1
    )
  }
  const curve = (v: number, h: number = 0) => {
    const pts: XYZ[] = []
    for (let i = lo * 3; i <= hi * 3; i++) pts.push(xy(i / 27, v, h))
    return pts
  }
  line(f, brass, 0.014, curve(0.03, 0.021), 1, 5)
  f.pipe(
    curve(0.016).map(([x, y, z], i) => [x, y, z, 0.049 - (0.027 * (lo * 3 + i)) / 27]),
    blackGold,
    7,
    1
  )
  line(f, gold, 0.009, curve(0.019, -0.022), 1, 4)
  line(f, bronze, 0.012, curve(0.14, 0.026), 1, 4)
  for (let j = lo; j <= hi; j++) {
    const u = j / 9
    const pt = xy(u, 0.027, 0.019)
    f.ell(pt, [0.018, 0.028, 0.032], brass, 6, 4)
  }
  if (tip) {
    line(
      f,
      brass,
      0.009,
      [0, 0.146, 0.284, 0.466, 0.648, 0.807, 0.916, 1].map((v) => xy(1, v)),
      1,
      5
    )
    f.pipe(
      [
        [...xy(0.634, 0.021, 0.014), 0.008, 0.006],
        [...xy(0.739, 0.016, 0.014), 0.055, 0.036],
        [...xy(0.882, 0.011, 0.012), 0.069, 0.034],
        [...xy(1, 0.03), 0.045, 0.022],
        [...xy(1.041, 0.118, 0.042), 0.009, 0.011],
        [...xy(1.049, 0.18, 0.086), 0.001, 0.001],
      ],
      cinnabar,
      8,
      2,
      axisZ
    )
    f.pipe(
      [
        [...xy(0.788, 0.031, 0.047), 0.014],
        [...xy(0.912, 0.011, 0.058), 0.022],
        [...xy(1, 0.034, 0.014), 0.015],
        [...xy(1.039, 0.15, 0.053), 0.002],
      ],
      gold,
      6,
      2
    )
    f.pipe(
      [
        [...xy(0.693, 0.124, 0.041), 0.007],
        [...xy(0.819, 0.146, 0.048), 0.029, 0.014],
        [...xy(0.901, 0.112, 0.042), 0.023, 0.011],
        [...xy(1.047, 0.283, 0.091), 0.001],
      ],
      brass,
      6,
      2,
      axisZ
    )
    return
  }
  const [jx, jy, jz] = xy(elbowU, 0.027)
  f.ell([jx, jy, jz], [0.061, 0.066, 0.063], bronze, 8, 5)
  ringXY(f, brass, jx, jy, jz - 0.051, 0.049, 0.009, 11)
  f.ell([jx, jy, jz - 0.052], [0.032, 0.034, 0.019], amber, 8, 5)
  for (const d of pair) {
    // 锁骨处包铜护叶与玉扣。上下两面都能看到铜叶压入竹骨。
    const pt = (u: number, v: number, h: number, r: number, s: number): Spline => [...xy(u, v, d * h), r, s]
    f.pipe(
      [
        pt(0.012, 0.298, 0.063, 0.123, 0.07),
        pt(0.096, 0.306, 0.046, 0.194, 0.051),
        pt(0.211, 0.277, 0.039, 0.116, 0.04),
        pt(0.341, 0.204, 0.036, 0.063, 0.025),
        pt(0.411, 0.194, 0.039, 0.001, 0.001),
      ],
      peacock,
      8,
      2,
      axisZ
    )
    f.pipe(
      [
        pt(0.017, 0.558, 0.04, 0.018, 0.014),
        pt(0.131, 0.476, 0.067, 0.022, 0.019),
        pt(0.201, 0.403, 0.059, 0.016, 0.01),
        pt(0.307, 0.272, 0.057, 0.008, 0.008),
        pt(0.374, 0.209, 0.047, 0.001, 0.001),
      ],
      gold,
      5,
      2,
      axisZ
    )
    f.pipe(
      [
        pt(0.037, 0.046, 0.064, 0.008, 0.008),
        pt(0.174, 0.106, 0.053, 0.017, 0.012),
        pt(0.263, 0.149, 0.057, 0.007, 0.006),
        pt(0.396, 0.196, 0.043, 0.001, 0.001),
      ],
      brass,
      5,
      2,
      axisZ
    )
    const [x, y, z] = xy(0.152, 0.272, d * 0.095)
    f.ell([x, y, z], [0.126, 0.039, 0.11], bronze, 10, 5)
    f.ring(y + d * 0.027, x, z, 0.082, 0.013, gold, 13, 4)
    f.ell([x, y + d * 0.038, z], [0.072, 0.037, 0.071], cinnabar, 10, 5)
    f.ell([x, y + d * 0.067, z], [0.038, 0.024, 0.037], jade, 8, 5)
  }
}
function bird(f: Forge) {
  // 铜铸凤首：三层钩喙、狭窄瞳火和反卷羽冠。体侧出榫，翼轴藏于胸甲内。
  f.pipe(
    [
      [0, 0.027, -0.527, 0.069, 0.102],
      [0, 0.041, -0.361, 0.18, 0.191],
      [0, 0.043, -0.138, 0.235, 0.222],
      [0, 0.022, 0.081, 0.201, 0.189],
      [0, -0.006, 0.286, 0.13, 0.102],
      [0, 0.017, 0.533, 0.017, 0.024],
    ],
    ink,
    15,
    2
  )
  f.pipe(
    [
      [0, -0.063, -0.452, 0.089, 0.081],
      [0, -0.176, -0.256, 0.131, 0.079],
      [0, -0.166, -0.071, 0.159, 0.098],
      [0, -0.139, 0.112, 0.106, 0.067],
      [0, -0.017, 0.435, 0.011, 0.008],
    ],
    blue,
    11,
    2
  )
  f.pipe(
    [
      [0, 0.036, -0.49, 0.083, 0.088],
      [0, 0.016, -0.586, 0.102, 0.069],
      [0, -0.059, -0.656, 0.054, 0.047],
      [0, -0.146, -0.671, 0.019, 0.021],
      [0, -0.188, -0.63, 0.001, 0.001],
    ],
    brass,
    10,
    2
  )
  f.pipe(
    [
      [0, -0.064, -0.479, 0.096, 0.046],
      [0, -0.086, -0.539, 0.072, 0.037],
      [0, -0.114, -0.652, 0.016, 0.008],
    ],
    blackGold,
    9,
    2
  )
  line(
    f,
    gold,
    0.014,
    [
      [0, 0.141, -0.472],
      [0, 0.091, -0.559],
      [0, 0.028, -0.628],
      [0, -0.057, -0.687],
      [0, -0.127, -0.675],
    ],
    2
  )
  f.pipe(
    [
      [0, 0.021, -0.534, 0.039, 0.036],
      [0, 0.143, -0.449, 0.072, 0.054],
      [0, 0.238, -0.249, 0.084, 0.033],
      [0, 0.303, -0.044, 0.043, 0.026],
      [0, 0.383, 0.162, 0.001, 0.001],
    ],
    cinnabar,
    9,
    2
  )
  line(
    f,
    brass,
    0.009,
    [
      [0, 0.043, -0.551],
      [0, 0.174, -0.488],
      [0, 0.268, -0.261],
      [0, 0.304, -0.129],
      [0, 0.354, 0.067],
    ],
    2
  )
  for (const d of pair) {
    const q = (x: number, y: number, z: number, r: number, h: number = r): Spline => [d * x, y, z, r, h]
    f.pipe(
      [
        q(0.037, 0.007, -0.518, 0.036, 0.034),
        q(0.111, 0.019, -0.482, 0.046, 0.044),
        q(0.162, 0.062, -0.397, 0.064, 0.053),
        q(0.209, 0.117, -0.316, 0.023, 0.021),
      ],
      gap,
      8,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.061, -0.009, -0.539, 0.002),
        q(0.124, 0.018, -0.51, 0.021, 0.023),
        q(0.179, 0.057, -0.439, 0.026, 0.023),
        q(0.216, 0.111, -0.368, 0.001),
      ],
      ember,
      8,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.028, 0.023, -0.534, 0.012),
        q(0.13, 0.082, -0.503, 0.044, 0.033),
        q(0.193, 0.137, -0.392, 0.048, 0.041),
        q(0.251, 0.163, -0.199, 0.024, 0.037),
        q(0.294, 0.224, -0.147, 0.002),
      ],
      bronze,
      8,
      2,
      axisY
    )
    line(
      f,
      gold,
      0.01,
      [
        [d * 0.028, 0.021, -0.546],
        [d * 0.137, 0.056, -0.523],
        [d * 0.23, 0.134, -0.384],
        [d * 0.268, 0.176, -0.283],
        [d * 0.281, 0.207, -0.19],
      ],
      2
    )
    f.pipe(
      [
        q(0.027, 0.069, -0.506, 0.034, 0.033),
        q(0.141, 0.159, -0.352, 0.086, 0.057),
        q(0.231, 0.216, -0.209, 0.075, 0.041),
        q(0.289, 0.259, -0.004, 0.041, 0.021),
        q(0.393, 0.388, 0.259, 0.003, 0.001),
      ],
      vermilion,
      8,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.044, 0.093, -0.52, 0.007, 0.007),
        q(0.146, 0.212, -0.379, 0.015, 0.017),
        q(0.233, 0.259, -0.178, 0.011, 0.013),
        q(0.328, 0.321, 0.128, 0.007),
        q(0.392, 0.386, 0.256, 0.001),
      ],
      gold,
      6,
      2
    )
    f.pipe(
      [
        q(0.061, 0.13, -0.421, 0.012),
        q(0.138, 0.203, -0.32, 0.011),
        q(0.192, 0.315, -0.21, 0.013),
        q(0.248, 0.412, 0.032, 0.001),
      ],
      brass,
      5,
      2
    )
    f.pipe(
      [
        q(0.036, -0.051, -0.504, 0.026, 0.017),
        q(0.131, -0.056, -0.472, 0.054, 0.036),
        q(0.186, -0.02, -0.34, 0.074, 0.048),
        q(0.219, 0.046, -0.207, 0.028),
        q(0.283, 0.164, -0.087, 0.001),
      ],
      peacock,
      8,
      2,
      axisY
    )
    f.pipe(
      [
        q(0.057, -0.039, -0.509, 0.009),
        q(0.134, -0.039, -0.481, 0.014),
        q(0.199, -0.003, -0.393, 0.012),
        q(0.24, 0.063, -0.314, 0.003),
      ],
      gold,
      5,
      2
    )
    for (let i = 0; i < 3; i++) {
      const z = -0.326 + 0.115 * i
      f.pipe(
        [
          q(0.148, -0.076, z - 0.073, 0.021),
          q(0.165, -0.141, z, 0.039, 0.022),
          q(0.093, -0.218, z + 0.031, 0.027, 0.022),
          q(0.013, -0.246, z + 0.068, 0.009),
        ],
        i === 1 ? copper : brass,
        6,
        2,
        axisZ
      )
    }
    for (let j = 0; j < 3; j++) {
      const x = 0.048 + 0.061 * j,
        z = 0.426 - 0.056 * j
      f.pipe(
        [
          q(0.018 + 0.032 * j, 0.042, 0.001, 0.068, 0.046),
          q(x, 0.036, 0.184, 0.067, 0.044),
          q(x * 1.407, 0.043, z, 0.065, 0.027),
          q(x * 1.783, 0.057, z + 0.21, 0.051, 0.021),
          q(x * 2.264, 0.111, z + 0.349, 0.028, 0.016),
          q(x * 2.752, 0.163, z + 0.487, 0.001, 0.001),
        ],
        j === 1 ? peacock : ink,
        7,
        2,
        axisX
      )
      f.pipe(
        [
          q(x, 0.081, 0.184, 0.012, 0.013),
          q(x * 1.407, 0.071, z, 0.01, 0.011),
          q(x * 1.783, 0.078, z + 0.21, 0.008, 0.009),
          q(x * 2.264, 0.128, z + 0.349, 0.009, 0.008),
          q(x * 2.752, 0.164, z + 0.485, 0.001, 0.001),
        ],
        j === 1 ? gold : bronze,
        5,
        2
      )
    }
    // 尾榫和转向用的小铜爪。
    f.pipe(
      [
        q(0.086, -0.121, 0.064, 0.033),
        q(0.109, -0.236, 0.131, 0.028),
        q(0.161, -0.234, 0.057, 0.019),
        q(0.166, -0.18, 0.018, 0.001),
      ],
      bronze,
      6,
      2
    )
  }
  for (let i = 0; i < 4; i++) {
    const y = 0.247 - 0.034 * i,
      z = -0.094 + i * 0.103
    for (const d of pair) {
      f.pipe(
        [
          [0, y + 0.016, z + 0.087, 0.029, 0.023],
          [d * 0.092, y - 0.011, z + 0.041, 0.043, 0.026],
          [d * 0.168, y - 0.061, z, 0.032, 0.019],
          [d * 0.181, y - 0.117, z - 0.022, 0.007, 0.006],
        ],
        i === 1 ? bronze : peacock,
        7,
        2,
        axisZ
      )
      line(
        f,
        brass,
        0.008,
        [
          [0, y + 0.032, z + 0.105],
          [d * 0.092, y + 0.003, z + 0.079],
          [d * 0.16, y - 0.051, z + 0.033],
          [d * 0.17, y - 0.095, z + 0.004],
        ],
        2
      )
    }
  }
  f.ell([0, 0.132, -0.509], [0.042, 0.068, 0.026], amber, 8, 5)
  ringXY(f, bronze, 0, -0.166, -0.367, 0.072, 0.016, 12)
  f.ell([0, -0.168, -0.372], [0.053, 0.056, 0.022], flame, 9, 6)
}
function kiteRibbon(f: Forge) {
  const path: Spline[] = [
    [0.057, 0.017, -0.065, 0.039, 0.006],
    [0.096, -0.019, 0.124, 0.058, 0.006],
    [0.156, -0.169, 0.367, 0.093, 0.007],
    [0.226, -0.337, 0.574, 0.081, 0.006],
    [0.366, -0.461, 0.873, 0.049, 0.006],
    [0.443, -0.41, 1.041, 0.061, 0.006],
    [0.538, -0.267, 1.313, 0.022, 0.003],
    [0.588, -0.277, 1.476, 0.001, 0.001],
  ]
  const start = f.cut.length
  f.pipe(path, vermilion, 8, 3)
  for (let i = start; i < f.cut.length; i += 3) {
    f.cut[i] *= 0.47
    f.cut[i + 1] *= 2
    f.cut[i + 2] = 5
  }
  for (const d of pair)
    line(
      f,
      brass,
      0.005,
      path.map(([x, y, z, w]) => [x + d * 0.79 * w, y + 0.006, z]),
      3,
      4
    )
  f.pipe(
    [
      [0.104, -0.119, 0.27, 0.031, 0.004],
      [0.131, -0.267, 0.449, 0.039, 0.006],
      [0.152, -0.411, 0.671, 0.052, 0.007],
      [0.284, -0.587, 0.932, 0.026, 0.004],
      [0.393, -0.565, 1.136, 0.001, 0.001],
    ],
    red,
    6,
    3
  )
  f.pipe(
    [
      [0.081, -0.007, 0.181, 0.009],
      [0.155, -0.133, 0.414, 0.014],
      [0.346, -0.339, 0.842, 0.005],
      [0.466, -0.319, 1.093, 0.001],
    ],
    brass,
    5,
    3
  )
}
export function makeKite() {
  const root = new T.Group(),
    body = group(root),
    { mat, state } = paintedMaterial()
  root.name = 'SwallowKite'
  attach(body, mat, 'PaintedBird', bird)
  const wings = pair.map((d) => {
    const side = group(body)
    side.position.set(d * 0.074, 0.012, 0)
    side.scale.x = d
    const wing = attach(side, mat, 'Wing' + d, (f) => wingJoint(f, false), 'Wing')
    const tip = attach(wing, mat, 'Quills' + d, (f) => wingJoint(f, true), 'Quills')
    tip.position.set(span * elbowU, wingY(elbowU), 0)
    const tail = attach(body, mat, 'KiteString' + d, kiteRibbon, 'KiteString')
    tail.position.set(d * 0.021, 0.034, 0.267)
    tail.scale.x = d
    return { wing, tip, tail }
  })
  function update(e: Enemy, u: number) {
    const k = u * 7.14 + 0.941 * e.idx,
      t = e.timed,
      pounce = e.state === 'pounce'
    const rise = pounce ? bell(0, 0.286, 0.54, t) : 0,
      drive = pounce ? bell(0.351, 0.628, 0.873, t) : 0
    const fold = pounce ? step(0.309, 0.442, t) * (1 - step(0.605, 0.733, t)) : 0
    const strike = pounce ? bell(0.568, 0.656, 0.758, t) : 0,
      brake = pounce ? bell(0.624, 0.768, 0.992, t) : 0
    const hit = recoil(e),
      stop = abs(hit),
      flight = 1 - (pounce ? step(0.005, 0.216, t) * (1 - step(0.768, 1, t)) : 0)
    // 起势先展翅悬停，随后内翼后掠、翼梢收拢，以喙刺入。命中后先展翼刹停，再拉起。
    body.position.set(
      0.093 * hit,
      1.436 + 0.106 * sin(0.416 * k) * flight + 0.561 * rise - 0.561 * drive - 0.084 * strike + 0.134 * stop,
      0.146 * rise - 0.214 * strike + 0.093 * brake + 0.172 * stop
    )
    body.rotation.set(
      -0.058 + 0.103 * cos(k * 0.439) * flight - 0.337 * rise - 0.336 * drive + 0.414 * brake + 0.33 * stop,
      0.069 * cos(k * 0.37) * flight + 0.328 * hit,
      0.101 * sin(k * 0.44) * flight + 0.421 * hit
    )
    for (let j = 0; j < 2; j++) {
      const d = pair[j],
        { wing, tip, tail } = wings[j],
        injured = max(0, d * hit)
      const beat = k + 0.121 * d
      wing.position.x = 0.031 * fold + 0.034 * injured + 0.024 * brake
      wing.rotation.set(
        -0.19 - 0.113 * cos(beat + 0.11) * flight - 0.26 * rise + 0.113 * fold + 0.212 * brake,
        -0.061 - 0.581 * fold - 0.076 * strike + 0.024 * brake - 0.269 * injured,
        0.089 + 0.467 * sin(beat) * flight + 0.232 * rise + 0.258 * fold + 0.539 * brake - 0.811 * injured,
        'YXZ'
      )
      tip.rotation.z =
        0.308 * sin(beat - 1.106) * flight + 0.137 * rise + 0.96 * fold - 0.312 * brake - 0.425 * injured
      tail.rotation.set(
        0.127 * sin(k * 0.583 + d * 0.311) - 0.106 * rise + 0.127 * drive - 0.676 * brake - 0.242 * stop,
        0.127 * sin(k * 0.327) - d * 0.106 * rise - d * 0.063 * brake - 0.231 * hit,
        0.137 * sin(k * 0.537 + d * 0.36) - 0.359 * hit
      )
    }
    state.set(
      saturate(e.flash * 7) * 0.781,
      0,
      0,
      0.866 + 0.13 * sin(k * 0.648) + 2.52 * rise + 1.26 * drive + 2.07 * strike
    )
  }
  return { root, update }
}
