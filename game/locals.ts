import * as T from 'three'
import { V, P, dist, face, delta, clamp, PI } from './core'
import type { Journey } from './journey'
import { shade } from './fx'

// 归城街景。每位居民使用一张顶点色蒙皮网格，远处不更新骨架。
// 造型沿用青梧茶馆与云阙街市的颜色，人物以本地 -Z 为前方。
const { sin, cos, abs, max, min } = Math
const tau = PI * 2
const hair = 0x251c29,
  soot = 0x1e2433,
  cream = 0xede2c6,
  gold = 0xfac368
const tan = 0xb97841,
  straw = 0xe0ad61,
  brown = 0x673f2c
const vermilion = 0xc23423,
  celadon = 0x8ac1ad
const V3 = (x = 0, y = 0, z = 0) => new V(x, y, z)
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v))
type Point = [number, number, number]
type Profile = [number, number, number?, number?, number?]
type Job =
  | 'seller'
  | 'tea'
  | 'ferryman'
  | 'porter'
  | 'child'
  | 'girl'
  | 'silk'
  | 'elder'
  | 'guard'
  | 'kite'
  | 'boy'
  | 'potter'
type Person = { kind: Job; x: number; d: number; yaw: number; scale: number; dye: number; trim: number }

// 木板、石沿和衣料共用一组可平铺的多频噪声。几种表面的光泽和纹理方向各不相同。
type Grain = 'timber' | 'linen' | 'porcelain' | 'paving' | 'page' | 'plain'
const palette = new Map<Grain, T.MeshStandardMaterial>()
function randomSeed(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
function surface(kind: Grain) {
  const shared = palette.get(kind)
  if (shared) return shared
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.79,
    metalness: 0.04,
  })
  palette.set(kind, mat)
  if (kind === 'plain') return mat
  const n = kind === 'timber' || kind === 'paving' ? 256 : 128
  const rand = randomSeed(2189),
    rough = new Float32Array(n * n)
  const tones = new Uint8Array(n * n * 4),
    relief = new Uint8Array(n * n * 4)
  for (let l = 4; l <= n; l *= 2) {
    const grain = Float32Array.from({ length: l * l }, () => rand() - 0.5)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const u = (i * l) / n,
          v = (j * l) / n,
          a = Math.floor(u),
          b = Math.floor(v),
          c = (a + 1) % l,
          d = (b + 1) % l
        const x = smooth(u - a),
          y = smooth(v - b)
        rough[j * n + i] +=
          ((grain[b * l + a] * (1 - x) + grain[b * l + c] * x) * (1 - y) +
            (grain[d * l + a] * (1 - x) + grain[d * l + c] * x) * y) *
          (4 / l) ** 0.29
      }
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i
      const u = (i * tau) / n,
        v = (j * tau) / n,
        r = rough[k],
        s = rand() - 0.5
      let tone = 225
      if (kind === 'timber') {
        const layer = v * 9 + 0.027 * r + 0.54 * sin(4 * v - u) + 0.25 * sin(3 * u - v) + 0.12 * sin(v * 15)
        const figure = 0.24 * sin(2 * layer) + 0.09 * sin(layer * 7) + 0.036 * cos(layer * 16)
        rough[k] = 0.42 * r + figure + 0.14 * s
        tone = 200 + 41 * r + 121 * figure + 19 * s
      } else if (kind === 'paving') {
        rough[k] = 0.65 * r + 0.4 * s
        tone = 215 + 62 * r + 46 * s - 41 * (1 - smooth(abs(r) * 12))
      } else if (kind === 'linen') {
        const linen = sin(46 * u) * cos(54 * v)
        const diamond = abs(sin(3 * u + 4 * v) * sin(3 * u - 4 * v))
        tone = 222 + 11 * r + 19 * linen + 11 * s + 19 * (1 - smooth(diamond * 7))
        rough[k] = 0.061 * r + 0.093 * linen
      } else {
        const paper = kind === 'page'
        rough[k] = (paper ? 0.073 : 0.034) * s + 0.014 * r
        tone = 231 + r * (paper ? 21 : 13) + s * (paper ? 27 : 9)
      }
      tones[k * 4] = tones[k * 4 + 1] = tones[k * 4 + 2] = min(255, max(0, tone))
      tones[k * 4 + 3] = 255
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const dx = rough[j * n + ((i + n - 1) % n)] - rough[j * n + ((i + 1) % n)]
      const dy = rough[((j + n - 1) % n) * n + i] - rough[((j + 1) % n) * n + i]
      const k = (j * n + i) * 4
      relief[k] = 127.5 + 84 * dx
      relief[k + 1] = 127.5 + 84 * dy
      relief[k + 2] = 249
      relief[k + 3] = 255
    }
  function map(bytes: Uint8Array) {
    const t = new T.DataTexture(bytes, n, n)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.generateMipmaps = true
    t.anisotropy = 4
    t.minFilter = T.LinearMipmapLinearFilter
    t.magFilter = T.LinearFilter
    t.needsUpdate = true
    return t
  }
  mat.map = map(tones)
  mat.normalMap = map(relief)
  mat.roughness = kind === 'porcelain' ? 0.29 : kind === 'timber' ? 0.594 : 0.79
  return mat
}

class Form {
  positions: number[] = []
  colors: number[] = []
  indices: number[] = []
  skin: number[] = []
  weights: number[] = []
  joint = 0
  pigment = new T.Color()
  vert(x: number, y: number, z: number, c: number, light = 1) {
    const k = this.positions.length / 3
    this.positions.push(x, y, z)
    const color = this.pigment.setHex(c)
    this.colors.push(color.r * light, color.g * light, color.b * light)
    this.skin.push(this.joint, 0, 0, 0)
    this.weights.push(1, 0, 0, 0)
    return k
  }
  face(a: number, b: number, c: number, d?: number) {
    this.indices.push(a, b, c)
    if (d !== undefined) this.indices.push(c, d, a)
  }
  geo(skin = false, kind: Grain = 'linen') {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    if (kind !== 'plain') {
      const uv = new Float32Array((2 * this.positions.length) / 3)
      const scale = kind === 'timber' ? 1.84 : kind === 'paving' ? 1.73 : kind === 'linen' ? 3.4 : 4.6
      for (let i = 0; i < this.positions.length / 3; i++) {
        const x = this.positions[i * 3],
          y = this.positions[i * 3 + 1],
          z = this.positions[i * 3 + 2]
        uv[2 * i] = (x + 0.37 * y + 0.46 * z) * scale
        uv[2 * i + 1] = (z - 0.63 * y + 0.044 * x) * scale
      }
      g.setAttribute('uv', new T.BufferAttribute(uv, 2))
    }
    if (skin) {
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(this.skin, 4))
      g.setAttribute('skinWeight', new T.Float32BufferAttribute(this.weights, 4))
    }
    g.setIndex(this.indices)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
  // 放样依次为高度、半宽、半深、横向偏移、纵向偏移。
  loft(c: number, x: number, z: number, rings: Profile[], n = 10, fold = 0, open = false) {
    const base = this.positions.length / 3
    for (let j = 0; j < rings.length; j++) {
      const [h, w, depth = w, dx = 0, dz = 0] = rings[j]
      for (let i = 0; i < n; i++) {
        const a = (-tau * i) / n,
          crease = 1 + fold * cos(a * 6 + 0.34 * j)
        const k = this.vert(
          x + dx + w * crease * sin(a),
          h,
          z + dz - depth * crease * cos(a),
          c,
          (0.78 + (0.22 * j) / (rings.length - 1)) * (1 + 1.55 * (crease - 1))
        )
        if (j) {
          const m = i < n - 1 ? k + 1 : k - n + 1
          this.face(k - n, m - n, m, k)
        }
      }
    }
    if (!open) {
      const last = base + n * (rings.length - 1)
      for (let i = 1; i < n - 1; i++) {
        this.face(base, base + i + 1, base + i)
        this.face(last, last + i, last + i + 1)
      }
    }
  }
  oval(c: number, x: number, y: number, z: number, w: number, h = w, d = w, n = 9, s = 5) {
    const rings: Profile[] = []
    for (let i = 0; i <= s; i++) {
      const a = (i / s - 0.5) * 2.93
      rings.push([y + h * sin(a), w * cos(a), d * cos(a)])
    }
    this.loft(c, x, z, rings, n)
  }
  rod(c: number, p: Point, r: Point, a: number, b = a, n = 7) {
    const start = V3(...p),
      end = V3(...r),
      up = end.clone().sub(start).normalize()
    const x = up
      .clone()
      .cross(abs(up.y) > 0.8 ? V3(0, 0, 1) : V3(0, 1, 0))
      .normalize()
    const y = up.clone().cross(x)
    const base = this.positions.length / 3
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < n; i++) {
        const u = (tau * i) / n,
          w = j ? b : a
        const q = (j ? end : start)
          .clone()
          .addScaledVector(x, cos(u) * w)
          .addScaledVector(y, sin(u) * w)
        const k = this.vert(q.x, q.y, q.z, c, 0.92 + 0.08 * j)
        if (j) {
          const m = i < n - 1 ? k + 1 : k - n + 1
          this.face(k - n, m - n, m, k)
        }
      }
    for (let i = 1; i < n - 1; i++) {
      this.face(base, base + i + 1, base + i)
      this.face(base + n, base + n + i, base + n + i + 1)
    }
  }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const base = this.positions.length / 3
    for (const dy of [-1, 1])
      for (const [dx, dz] of [
        [1, -1],
        [-1, -1],
        [-1, 1],
        [1, 1],
      ])
        this.vert(x + dx * w * 0.5, y + dy * h * 0.5, z + dz * d * 0.5, c, dy < 0 ? 0.79 : 1)
    for (let i = 0; i < 4; i++) {
      const a = base + i,
        b = base + ((i + 1) % 4)
      this.face(a, b, b + 4, a + 4)
    }
    this.face(base + 3, base + 2, base + 1, base)
    this.face(base + 4, base + 5, base + 6, base + 7)
  }
  bevel(c: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.011) {
    const b = min(w * 0.21, h * 0.32, d * 0.21, r),
      p = this.positions.length / 3
    for (let j = 0; j < 4; j++) {
      const q = j === 0 || j === 3 ? b * 0.69 : 0,
        a = w * 0.5 - q,
        t = d * 0.5 - q
      const v = y + [-h * 0.5, -h * 0.5 + b, h * 0.5 - b, h * 0.5][j]
      const corners = [
        [a - b, -t],
        [-a + b, -t],
        [-a, -t + b],
        [-a, t - b],
        [-a + b, t],
        [a - b, t],
        [a, t - b],
        [a, -t + b],
      ]
      for (let i = 0; i < 8; i++) {
        const k = this.vert(x + corners[i][0], v, z + corners[i][1], c, 0.76 + 0.08 * j)
        if (j > 0) {
          const n = i === 7 ? k - 7 : k + 1
          this.face(k - 8, n - 8, n, k)
        }
      }
    }
    for (let i = 1; i < 7; i++) {
      this.face(p, p + i + 1, p + i)
      this.face(p + 24, p + 24 + i, p + 25 + i)
    }
  }
  add(parent: T.Object3D, kind: Grain = 'plain') {
    const obj = new T.Mesh(this.geo(false, kind), surface(kind))
    obj.castShadow = true
    obj.receiveShadow = true
    parent.add(obj)
    return obj
  }
}

function faces(m: Form, job: Job, color: number, detail: number) {
  const child = job === 'girl' || job === 'child' || job === 'boy' || job === 'kite'
  const older = job === 'elder' || job === 'ferryman'
  const woman = job === 'tea' || job === 'silk' || job === 'girl'
  const black = older ? 0xaaa9a6 : hair
  const faceColor = older ? 0xd59a72 : woman || child ? 0xf5bd97 : 0xe1a17a
  m.loft(
    faceColor,
    0,
    0,
    [
      [1.439, 0.026, 0.038, 0, -0.052],
      [1.452, 0.048, 0.057, 0, -0.039],
      [1.474, 0.069, 0.076, 0, -0.023],
      [1.506, 0.087, 0.093, 0, -0.009],
      [1.534, 0.095, 0.101, 0, -0.001],
      [1.555, 0.097, 0.102],
      [1.587, 0.099, 0.104],
      [1.626, 0.097, 0.104],
      [1.674, 0.076, 0.081],
      [1.697, 0.046, 0.054],
    ],
    22
  )
  // 发际呈斜弧，后发从耳后一直包到颈侧。近景能看到双髻、发簪和垂落的红绳。
  for (let j = 0; j <= 10; j++) {
    const v = j / 10
    for (let i = 0; i < 24; i++) {
      const a = (-tau * i) / 24,
        h = 1.545 + 0.071 * cos(a) + 0.004 * sin(a * 6)
      const angle = Math.asin(clamp((h - 1.592) / 0.127, -0.96, 0.96))
      const b = angle * (1 - v) + 1.55 * v
      const k = m.vert(
        0.111 * cos(b) * sin(a),
        1.592 + 0.127 * sin(b),
        0.004 - 0.119 * cos(b) * cos(a),
        black,
        0.84 + v * 0.31 + 0.083 * cos(a * 7)
      )
      if (j) {
        const n = i === 23 ? k - 23 : k + 1
        m.face(k - 24, n - 24, n, k)
      }
    }
  }
  const strand = older ? 0xd2cbc1 : 0x3c2c38
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16
    let prev: Point | undefined
    for (let j = 0; j <= 6; j++) {
      const t = j / 6,
        angle = 0.13 + 1.33 * t,
        u = a + 0.29 * t
      const p: Point = [
        0.112 * cos(angle) * sin(u),
        1.592 + 0.128 * sin(angle),
        0.004 - 0.12 * cos(angle) * cos(u),
      ]
      if (prev) m.rod(strand, prev, p, 0.00196, 0.00189, 4)
      prev = p
    }
  }
  for (const s of [-1, 1]) {
    m.oval(faceColor, s * 0.094, 1.542, 0.0, 0.018, 0.027, 0.014, 9, 6)
    m.oval(0xc07d62, s * 0.102, 1.543, -0.008, 0.008, 0.014, 0.009, 7, 5)
    const eye: Point = [s * 0.038, 1.55, -0.096]
    m.oval(0xefd6be, ...eye, 0.022, 0.01, 0.008, 10, 5)
    m.oval(0x3a2226, s * 0.037, 1.553, -0.102, 0.009, child ? 0.012 : 0.01, 0.005, 8, 5)
    m.oval(0xfff9dd, s * 0.04, 1.557, -0.106, 0.0027, 0.0026, 0.002, 5, 3)
    m.rod(hair, [s * 0.018, 1.552, -0.102], [s * 0.038, 1.561, -0.103], 0.0017, 0.0029, 5)
    m.rod(hair, [s * 0.038, 1.561, -0.103], [s * 0.063, 1.556, -0.093], 0.0029, 0.00092, 5)
    m.rod(black, [s * 0.014, 1.576, -0.104], [s * 0.048, 1.583, -0.096], 0.0043, 0.0039, 5)
    m.rod(black, [s * 0.048, 1.583, -0.096], [s * 0.071, 1.579, -0.079], 0.0039, 0.0013, 5)
    m.rod(black, [s * 0.005, 1.621, -0.109], [s * 0.06, 1.615, -0.087], 0.012, 0.018)
    m.rod(black, [s * 0.06, 1.615, -0.087], [s * 0.095, 1.584, -0.045], 0.018, 0.014)
    m.rod(black, [s * 0.095, 1.585, -0.045], [s * 0.096, 1.519, -0.034], 0.014, 0.003)
    if (woman) {
      m.oval(gold, s * 0.107, 1.514, 0.0, 0.008, 0.013, 0.008, 6, 4)
      m.rod(detail, [s * 0.071, 1.68, 0.019], [s * 0.111, 1.732, 0.055], 0.007, 0.004)
      m.oval(gold, s * 0.11, 1.733, 0.055, 0.007, 0.01, 0.008, 6, 4)
      for (let k = 0; k < 5; k++) {
        const u = (k * tau) / 5
        m.oval(0xe9694b, s * (0.079 + 0.015 * cos(u)), 1.683 + 0.015 * sin(u), -0.031, 0.012, 0.013, 0.012, 7, 4)
      }
      m.oval(gold, s * 0.078, 1.683, -0.043, 0.008, 0.009, 0.007, 6, 4)
    }
    if (child) {
      m.oval(0xe88a6a, s * 0.061, 1.524, -0.08, 0.013, 0.007, 0.004, 7, 3)
      if (job !== 'boy') {
        m.oval(black, s * 0.085, 1.68, 0.037, 0.055, 0.056, 0.054, 13, 9)
        m.loft(
          vermilion,
          s * 0.085,
          0.037,
          [
            [1.646, 0.048],
            [1.657, 0.054],
          ],
          12
        )
        m.loft(
          gold,
          s * 0.085,
          0.037,
          [
            [1.649, 0.052],
            [1.652, 0.055],
          ],
          12
        )
        for (let k = 0; k < 3; k++) {
          const x = s * (0.11 + 0.012 * k)
          m.rod(k === 0 ? gold : 0xb92a20, [s * 0.115, 1.661, 0.066], [x, 1.593, 0.088], 0.007, 0.006, 5)
          m.rod(
            k === 0 ? gold : 0xc83028,
            [x, 1.593, 0.088],
            [x + s * 0.011, 1.555 + 0.019 * k, 0.065],
            0.006,
            0.0028,
            5
          )
        }
        m.oval(gold, s * 0.124, 1.654, 0.07, 0.013, 0.014, 0.011, 7, 4)
      }
    }
    if (older) {
      m.rod(black, [s * 0.003, 1.516, -0.112], [s * 0.06, 1.476, -0.091], 0.009, 0.004)
      m.rod(0xb27c5e, [s * 0.044, 1.539, -0.092], [s * 0.071, 1.532, -0.071], 0.0023, 0.0018, 4)
    }
  }
  m.loft(
    faceColor,
    0,
    -0.098,
    [
      [1.507, 0.008, 0.009],
      [1.514, 0.015, 0.016, 0, -0.002],
      [1.523, 0.012, 0.02],
      [1.558, 0.008, 0.007],
    ],
    12
  )
  m.oval(0xd88c77, 0, 1.479, -0.102, 0.015, 0.004, 0.0024, 8, 4)
  for (const s of [-1, 1]) m.rod(0x8c3f34, [0, 1.483, -0.104], [s * 0.023, 1.487, -0.0995], 0.00286, 0.0014, 5)
  if (older) {
    m.loft(
      black,
      0,
      -0.082,
      [
        [1.254, 0.011, 0.011, 0, -0.061],
        [1.365, 0.035, 0.027, 0, -0.037],
        [1.46, 0.064, 0.032],
      ],
      10,
      0.078
    )
  }
  if (job === 'porter' || job === 'ferryman') {
    m.loft(
      straw,
      0,
      0,
      [
        [1.648, 0.322],
        [1.662, 0.317],
        [1.775, 0.078],
        [1.79, 0.036],
      ],
      18
    )
    m.loft(
      tan,
      0,
      0,
      [
        [1.644, 0.329],
        [1.658, 0.329],
      ],
      18
    )
    for (let i = 0; i < 10; i++) {
      let a = (tau * i) / 10
      m.rod(tan, [0.06 * sin(a), 1.786, 0.06 * cos(a)], [0.313 * sin(a), 1.662, 0.313 * cos(a)], 0.0035, 0.0045, 4)
    }
    for (const s of [-1, 1]) m.rod(tan, [s * 0.127, 1.648, -0.022], [0, 1.414, -0.062], 0.005, 0.004, 4)
  } else if (job === 'guard' || job === 'potter') {
    m.loft(
      soot,
      0,
      0.015,
      [
        [1.632, 0.121],
        [1.685, 0.121],
        [1.732, 0.09, 0.114],
        [1.758, 0.074, 0.078],
      ],
      13
    )
    m.loft(
      detail,
      0,
      0.015,
      [
        [1.624, 0.123],
        [1.648, 0.123],
      ],
      13
    )
    m.oval(gold, 0, 1.64, -0.111, 0.018, 0.018, 0.009, 7, 4)
  } else if (!child || job === 'boy') {
    m.oval(black, 0, 1.737, 0.045, 0.065, 0.062, 0.068)
    m.loft(
      detail,
      0,
      0.04,
      [
        [1.704, 0.065],
        [1.722, 0.067],
      ],
      10
    )
    m.rod(gold, [-0.088, 1.731, 0.045], [0.131, 1.769, 0.045], 0.006, 0.008)
    m.oval(color, 0.117, 1.763, 0.041, 0.017, 0.024, 0.018, 7, 4)
  }
  return faceColor
}

// 每件道具跟随对应手腕或肩膀，保持握点与竹竿/篮柄对齐。
function parasol(m: Form, x: number, y: number, z: number, c: number) {
  m.rod(brown, [x, y - 0.13, z], [x, y + 1.12, z], 0.013)
  m.oval(gold, x, y + 1.13, z, 0.03, 0.055, 0.03)
  m.loft(
    c,
    x,
    z,
    [
      [y + 0.834, 0.675],
      [y + 0.975, 0.491],
      [y + 1.068, 0.262],
      [y + 1.105, 0.039],
    ],
    24,
    0,
    true
  )
  m.loft(
    gold,
    x,
    z,
    [
      [y + 0.83, 0.675],
      [y + 0.845, 0.675],
    ],
    24,
    0,
    true
  )
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12,
      p = (r: number, h: number): Point => [x + r * sin(a), y + h, z + r * cos(a)]
    m.rod(tan, p(0.01, 0.696), p(0.362, 1.003), 0.006, 0.007, 5)
    m.rod(cream, p(0.038, 1.105), p(0.491, 0.978), 0.006, 0.007, 5)
    m.rod(cream, p(0.491, 0.978), p(0.674, 0.844), 0.007, 0.006, 5)
    if (i % 2 === 0) m.rod(gold, p(0.672, 0.831), p(0.672, 0.754), 0.004, 0.009, 5)
  }
}

function basket(m: Form, x: number, y: number, z: number, fruit: number) {
  m.loft(
    straw,
    x,
    z,
    [
      [y, 0.163],
      [y + 0.188, 0.219],
      [y + 0.231, 0.206],
    ],
    13,
    0.032
  )
  for (let j = 0; j < 4; j++) {
    const r = 0.174 + j * 0.017
    m.loft(
      tan,
      x,
      z,
      [
        [y + 0.022 + j * 0.063, r],
        [y + 0.034 + j * 0.063, r],
      ],
      13,
      0,
      true
    )
  }
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10
    m.rod(
      tan,
      [x + 0.164 * sin(a), y, z + 0.164 * cos(a)],
      [x + 0.216 * sin(a), y + 0.214, z + 0.216 * cos(a)],
      0.006,
      0.005,
      4
    )
    const r = i < 7 ? 0.134 : 0.054,
      angle = i < 7 ? (i * tau) / 7 : (i * tau) / 3 + 0.21
    const u = x + r * cos(angle),
      v = z + r * sin(angle),
      h = y + (i < 7 ? 0.248 : 0.316) + 0.009 * cos(i * 2.37 + x)
    m.oval(i % 3 === 0 ? 0xeaa741 : fruit, u, h, v, 0.061, 0.057, 0.059, 9, 6)
    if (i > 5) {
      const dx = cos(angle),
        dz = sin(angle)
      m.rod(brown, [u, h + 0.049, v], [u + dx * 0.009, h + 0.081, v + dz * 0.009], 0.004, 0.002, 4)
      const leaf = (t: number, w: number, H: number, c: number) =>
        m.vert(u + t * dx - w * dz, h + H, v + t * dz + w * dx, c)
      const stem = leaf(0.004, 0, 0.065, 0x637935),
        tip = leaf(0.073, 0, 0.059, 0x6e9138)
      const ridge = leaf(0.043, 0, 0.082, 0xabbb36)
      m.face(stem, leaf(0.037, -0.021, 0.069, 0x488230), tip, ridge)
      m.face(tip, leaf(0.037, 0.021, 0.069, 0x427531), stem, ridge)
    }
  }
}

function lantern(m: Form, x: number, y: number, z: number) {
  m.rod(brown, [x, y, z], [x, y - 0.115, z], 0.008)
  m.oval(vermilion, x, y - 0.257, z, 0.132, 0.172, 0.132, 16, 10)
  for (const d of [0.116, 0.392])
    m.loft(
      gold,
      x,
      z,
      [
        [y - d - 0.026, 0.081],
        [y - d, 0.081],
      ],
      9
    )
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6,
      p = (r: number, h: number): Point => [x + r * sin(a), y - h, z + r * cos(a)]
    for (let j = 0; j < 6; j++) {
      const node = (t: number) => p(0.133 * cos(t), 0.257 + 0.172 * sin(t))
      m.rod(gold, node((j - 3) * 0.32), node((j - 2) * 0.32), 0.0034, 0.0034, 5)
    }
  }
  m.rod(0xd34623, [x, y - 0.425, z], [x, y - 0.554, z], 0.011, 0.028)
}

function citizen(def: Person, container: T.Group) {
  const { kind: job, x, d, yaw, dye, trim, scale } = def
  const child = ['child', 'girl', 'boy', 'kite'].includes(job)
  const woman = job === 'silk' || job === 'tea' || job === 'girl'
  const older = job === 'elder' || job === 'ferryman'
  const f = new Form()
  const root = new T.Group()
  root.position.copy(P(x, d))
  root.rotation.y = yaw
  root.scale.setScalar(scale)
  root.name = job
  const bones: T.Bone[] = [],
    anchors: V[] = []
  function joint(name: string, par: number, x: number, y: number, z = 0) {
    const b = new T.Bone(),
      p = V3(x, y, z),
      id = bones.length
    b.name = name
    bones.push(b)
    anchors.push(p)
    b.position.copy(p)
    if (par >= 0) {
      b.position.sub(anchors[par])
      bones[par].add(b)
    }
    f.joint = id
    return id
  }
  const hips = joint('腰', -1, 0, 0.936)
  // 衣襟顺着腰带交叠。行动中的短褂直接露出裤腿。
  const hem = job === 'child' ? 0.787 : woman ? 0.33 : older ? 0.41 : 0.686
  f.loft(
    dye,
    0,
    0,
    [
      [hem, 0.273, 0.21],
      [hem + 0.039, 0.266, 0.209],
      [0.825, 0.226, 0.174],
      [0.934, 0.196, 0.132],
      [1.03, 0.144, 0.104],
    ].filter((v, i) => i < 2 || v[0] > hem + 0.07) as Profile[],
    20,
    0.043
  )
  f.loft(
    trim,
    0,
    0,
    [
      [hem + 0.008, 0.28, 0.216],
      [hem + 0.027, 0.279, 0.214],
    ],
    16,
    0.048,
    true
  )
  if (woman) {
    for (const s of [-1, 1]) {
      f.rod(gold, [s * 0.085, hem + 0.015, -0.206], [s * 0.057, 0.943, -0.116], 0.005, 0.004, 4)
      for (let k = 0; k < 3; k++)
        f.oval(trim, s * (0.138 - 0.018 * k), hem + 0.058 + 0.046 * k, -0.191, 0.009, 0.021, 0.011, 6, 4)
    }
  }
  const body = joint('襟', hips, 0, 0.945)
  const chest: Profile[] = [
    [0.92, 0.168, 0.108],
    [1.052, 0.149, 0.11],
    [1.157, 0.164, 0.124],
    [1.182, 0.173, 0.127],
    [1.254, 0.179, 0.123],
    [1.318, 0.191, 0.119],
    [1.374, 0.215, 0.091],
    [1.401, 0.153, 0.078],
    [1.418, 0.117, 0.072],
    [1.434, 0.071, 0.067],
  ]
  f.loft(dye, 0, 0, chest, 20, 0.014)
  f.loft(
    0xecac85,
    0,
    0,
    [
      [1.381, 0.055],
      [1.502, 0.056],
    ],
    14
  )
  f.loft(
    trim,
    0,
    0,
    [
      [1.399, 0.088],
      [1.432, 0.079],
      [1.447, 0.076],
    ],
    16
  )
  f.loft(
    cream,
    0,
    0,
    [
      [1.439, 0.078],
      [1.447, 0.078],
    ],
    16
  )
  function robe(x: number, y: number, z: number): Point {
    const i = max(
      1,
      chest.findIndex((r) => r[0] >= y)
    )
    const [y0, x0, z0] = chest[i - 1],
      [y1, x1, z1] = chest[i]
    const u = clamp((y - y0) / (y1 - y0))
    const w = x0 + (x1 - x0) * u,
      h = z0! + (z1! - z0!) * u
    return [x, y, Math.sign(z) * h * Math.sqrt(max(0.01, 1 - (x / w) ** 2)) + z]
  }
  for (const s of [-1, 1]) {
    const end = s > 0 ? 1.135 : 1.284
    const band = (t: number, w: number) =>
      robe(s * (0.061 - 0.66 * t + 0.012 * sin(t * 16) + w), 1.424 - t, s > 0 ? -0.014 : -0.007)
    for (let j = 0; j < 12; j++) {
      const a = ((1.424 - end) * j) / 12,
        b = ((1.424 - end) * (j + 1)) / 12
      f.face(
        f.vert(...band(a, -0.014), cream),
        f.vert(...band(a, 0.014), cream),
        f.vert(...band(b, 0.014), cream),
        f.vert(...band(b, -0.014), cream)
      )
      f.rod(trim, band(a, 0.014), band(b, 0.014), 0.0052, 0.0052, 5)
      f.rod(gold, band(a, -0.013), band(b, -0.013), 0.0017, 0.0017, 4)
    }
  }
  f.loft(
    soot,
    0,
    0,
    [
      [0.934, 0.186, 0.126],
      [1.042, 0.161, 0.123],
    ],
    14
  )
  f.loft(
    trim,
    0,
    0,
    [
      [0.968, 0.182, 0.128],
      [0.99, 0.18, 0.128],
    ],
    14
  )
  f.oval(gold, 0.036, 0.982, -0.128, 0.038, 0.025, 0.012, 8, 4)
  f.rod(trim, [0.064, 0.961, -0.119], [0.112, 0.783, -0.157], 0.018, 0.024, 5)
  if (job === 'seller' || job === 'tea' || job === 'potter') {
    f.loft(
      cream,
      0,
      -0.143,
      [
        [0.613, 0.17, 0.033, 0, -0.091],
        [0.656, 0.17, 0.033, 0, -0.082],
        [0.877, 0.149, 0.03, 0, -0.042],
        [0.981, 0.142, 0.027],
      ],
      14,
      0.041
    )
    f.bevel(tan, 0, 0.798, -0.235, 0.18, 0.091, 0.013, 0.003)
    for (let i = 0; i < 3; i++) {
      f.rod(gold, robe(0.079, 1.335 - 0.058 * i, -0.008), robe(0.114, 1.329 - 0.058 * i, -0.008), 0.0034, 0.0038)
      f.oval(cream, ...robe(0.119, 1.329 - 0.058 * i, -0.01), 0.008, 0.008, 0.006, 7, 4)
    }
    for (const s of [-1, 1]) {
      f.rod(trim, [s * 0.139, 0.96, -0.172], [s * 0.164, 0.615, -0.251], 0.0045, 0.005)
      for (let i = 0; i < 5; i++) f.oval(gold, s * (0.031 + i * 0.023), 0.638, -0.257, 0.005, 0.007, 0.003, 6, 3)
    }
  }
  if (job === 'child') {
    // 小小的水波团花和纸船，正好朝向老桥的反打镜头。
    for (let i = 0; i < 40; i++) {
      const point = (j: number) => robe(0.093 * sin((j * tau) / 40), 1.222 + 0.104 * cos((j * tau) / 40), 0.0053)
      f.rod(0xf3aa42, point(i), point(i + 1), 0.0034, 0.0034, 5)
      if (i % 4 === 0) f.oval(cream, ...point(i), 0.005, 0.005, 0.004, 5, 3)
    }
    const at = (x: number, y: number, c: number) => f.vert(...robe(x, 1.229 + y, 0.008), c)
    f.face(
      at(-0.071, 0.001, cream),
      at(0.071, 0.001, cream),
      at(0.039, -0.03, 0xfdb949),
      at(-0.033, -0.03, 0xfdb949)
    )
    f.face(at(-0.036, 0.008, cream), at(0.006, 0.067, cream), at(0.006, 0.008, 0xf6c04e))
    f.face(at(0.012, 0.008, 0xf6c04e), at(0.012, 0.057, cream), at(0.051, 0.008, 0xfabb42))
    for (let i = 0; i < 16; i++) {
      const wave = (j: number) => robe(-0.059 + j * 0.0074, 1.181 + 0.005 * sin(j * 1.21), 0.006)
      f.rod(0x68a6a5, wave(i), wave(i + 1), 0.0038, 0.0038, 5)
    }
    for (const s of [-1, 1]) {
      f.rod(0xd1a158, robe(0.035 * s, 1.418, 0.008), robe(0.146 * s, 1.343, 0.007), 0.004, 0.008)
      f.rod(0x803630, [0, 1.003, 0.132], [s * 0.084, 0.969, 0.152], 0.018, 0.024)
      f.rod(0xe9a34b, [s * 0.041, 0.979, 0.144], [s * 0.097, 0.805, 0.205], 0.014, 0.011)
      f.oval(gold, s * 0.097, 0.809, 0.21, 0.014, 0.019, 0.015, 7, 4)
    }
  }
  if (job === 'porter') {
    // 肩上的扁担和两头蔬果。
    f.rod(straw, [-0.91, 1.348, -0.027], [0.02, 1.405, -0.027], 0.022, 0.027)
    f.rod(straw, [0.02, 1.405, -0.027], [0.91, 1.348, -0.027], 0.027, 0.022)
    for (const s of [-1, 1]) {
      for (const t of [-1, 1])
        f.rod(tan, [0.85 * s, 1.344, -0.027], [0.85 * s, 0.67, 0.188 * t - 0.027], 0.009, 0.005)
      basket(f, 0.85 * s, 0.424, -0.027, s > 0 ? 0xd74229 : 0x93b347)
    }
  }
  if (job === 'guard') {
    for (const s of [-1, 1]) {
      f.loft(
        soot,
        s * 0.194,
        0,
        [
          [1.266, 0.115],
          [1.38, 0.107],
          [1.422, 0.062],
        ],
        10
      )
      f.loft(
        gold,
        s * 0.194,
        0,
        [
          [1.26, 0.117],
          [1.282, 0.116],
        ],
        10
      )
    }
  }
  if (job === 'potter' || job === 'boy') {
    // 归家包袱和斜挎带。
    f.oval(trim, 0, 1.196, 0.158, 0.238, 0.218, 0.143, 11, 7)
    f.rod(tan, [0.172, 1.374, -0.069], [-0.131, 1.047, -0.138], 0.019)
    f.rod(gold, [0.032, 1.31, 0.28], [0.05, 1.324, 0.322], 0.034)
  }
  const head = joint('首', body, 0, 1.459)
  const skin = faces(f, job, dye, trim)
  const profile = child ? 1.26 : older ? 1.065 : 1
  const arms: number[] = [],
    elbows: number[] = [],
    legs: number[] = [],
    knees: number[] = [],
    feet: number[] = []
  let wheelId = -1
  for (const s of [1, -1]) {
    const a = s * 0.196
    const upper = joint('肩' + s, body, a, 1.352)
    arms.push(upper)
    f.loft(
      dye,
      a,
      0,
      [
        [1.03, 0.078],
        [1.077, 0.091],
        [1.089, 0.097],
        [1.114, 0.088],
        [1.125, 0.098],
        [1.179, 0.087],
        [1.274, 0.081],
        [1.35, 0.078],
        [1.38, 0.054],
      ],
      14,
      0.033
    )
    f.oval(dye, a, 1.341, 0, 0.08, 0.067, 0.081, 13, 7)
    if (child || woman) {
      f.loft(
        trim,
        a,
        0,
        [
          [1.258, 0.087],
          [1.27, 0.087],
        ],
        14,
        0.03
      )
      f.loft(
        cream,
        a,
        0,
        [
          [1.25, 0.087],
          [1.255, 0.087],
        ],
        14,
        0.03
      )
      f.oval(gold, a + s * 0.078, 1.31, 0.009, 0.008, 0.022, 0.019, 8, 4)
    }
    const elbow = joint('肘' + s, upper, a, 1.071)
    elbows.push(elbow)
    f.loft(
      dye,
      a,
      0,
      [
        [0.809, 0.079],
        [0.847, 0.097],
        [0.884, 0.096],
        [0.922, 0.092],
        [0.973, 0.083],
        [1.063, 0.088],
        [1.115, 0.067],
      ],
      14,
      0.044
    )
    f.loft(
      gold,
      a,
      0,
      [
        [0.862, 0.099],
        [0.872, 0.099],
      ],
      14,
      0.033
    )
    f.loft(
      trim,
      a,
      0,
      [
        [0.888, 0.097],
        [0.893, 0.096],
      ],
      14,
      0.037
    )
    f.loft(
      trim,
      a,
      0,
      [
        [0.799, 0.092],
        [0.826, 0.094],
      ],
      10
    )
    f.loft(
      cream,
      a,
      0,
      [
        [0.776, 0.068],
        [0.8, 0.079],
      ],
      10
    )
    f.oval(skin, a, 0.748, 0, 0.035, 0.054, 0.045, 9, 5)
    f.oval(skin, a - s * 0.036, 0.748, -0.026, 0.016, 0.035, 0.019, 7, 4)
    for (let i = 0; i < 4; i++) {
      const z = 0.018 * i - 0.028,
        h = 0.68 + (i === 3 ? 0.018 : i === 1 ? 0 : 0.008)
      f.rod(skin, [a, 0.735, z], [a + s * 0.006, h, z], 0.013, 0.009, 6)
      f.rod(skin, [a + s * 0.006, h, z], [a - s * 0.011, h - 0.018, z], 0.009, 0.007, 6)
    }
    if (job === 'elder' && s > 0) {
      // 手杖采用预置持握角度，动画只让它轻微摆动。
      f.rod(brown, [a, 0.8, -0.056], [a, 0.022, 0.176], 0.018, 0.014)
      f.oval(gold, a, 0.825, -0.057, 0.028)
    }
    if (job === 'silk' && s > 0) {
      // 油纸伞单独绑在腕下的反向旋转节点，伞面保持水平。
      joint('伞柄', elbow, a, 0.742, 0)
      parasol(f, a, 0.742, 0, 0xb73835)
    }
    if (job === 'girl' && s > 0) {
      joint('灯柄', elbow, a, 0.742, 0)
      lantern(f, a, 0.742, 0)
    }
    if (job === 'kite' && s > 0) {
      const handle = joint('风车柄', elbow, a, 0.742, 0)
      f.rod(tan, [a, 0.677, 0], [a, 1.146, 0], 0.008)
      wheelId = joint('纸风车', handle, a, 1.146, 0)
      for (let i = 0; i < 5; i++) {
        const theta = (tau * i) / 5
        const p = f.vert(a, 1.146, -0.012, cream),
          c = i % 2 ? gold : vermilion
        const at = (tt: number, r: number, z: number) => f.vert(a + sin(tt) * r, 1.146 + cos(tt) * r, z, c)
        const h = at(theta, 0.218, 0.024),
          w = at(theta + 0.8, 0.18, -0.041),
          k = at(theta + 0.65, 0.077, -0.062)
        f.face(p, h, w, k)
      }
      f.oval(celadon, a, 1.146, -0.042, 0.031)
    }
    const l = s * 0.099
    const thigh = joint('腿' + s, hips, l, 0.922)
    legs.push(thigh)
    f.loft(
      soot,
      l,
      0,
      [
        [0.447, 0.069, 0.075],
        [0.54, 0.087, 0.088],
        [0.863, 0.093, 0.095],
        [0.949, 0.08, 0.089],
      ],
      9,
      0.036
    )
    const knee = joint('膝' + s, thigh, l, 0.496)
    knees.push(knee)
    f.loft(
      soot,
      l,
      0,
      [
        [0.056, 0.049],
        [0.221, 0.055],
        [0.365, 0.071],
        [0.415, 0.061],
        [0.458, 0.073],
        [0.535, 0.067],
      ],
      9,
      0.035
    )
    f.loft(
      brown,
      l,
      0,
      [
        [0.051, 0.05],
        [0.183, 0.058],
        [0.289, 0.065],
      ],
      10
    )
    for (const h of [0.156, 0.253])
      f.loft(
        tan,
        l,
        0,
        [
          [h, 0.069],
          [h + 0.022, 0.068],
        ],
        10
      )
    feet.push(joint('足' + s, knee, l, 0.084))
    f.loft(
      brown,
      l,
      -0.055,
      [
        [0.003, 0.063, 0.139],
        [0.056, 0.065, 0.143],
        [0.083, 0.057, 0.115],
        [0.117, 0.054, 0.09, 0, 0.045],
      ],
      10
    )
    f.loft(
      soot,
      l,
      -0.055,
      [
        [0, 0.065, 0.14],
        [0.023, 0.066, 0.14],
      ],
      10
    )
  }

  const mesh = new T.SkinnedMesh(f.geo(true), surface('linen'))
  mesh.add(bones[0])
  mesh.bind(new T.Skeleton(bones))
  bones[head].scale.setScalar(profile)
  mesh.castShadow = true
  mesh.boundingSphere = new T.Sphere(V3(0, 1.18, 0), 1.95)
  root.add(mesh)
  const shadow = shade()
  shadow.position.y = 0.036
  shadow.scale.set(1.54, 1.34, 1)
  root.add(shadow)
  container.add(root)
  const origin = P(x, d),
    offset = (x * 0.4 + d * 0.77) % tau
  const handParents = bones.filter((b) => b.name.endsWith('柄'))
  const arm = (i: number, raise: number, open: number, bend: number) => {
    const s = i === 0 ? 1 : -1
    bones[arms[i]].rotation.set(raise, 0, s * open, 'ZXY')
    bones[elbows[i]].rotation.set(bend, 0, 0)
  }
  let heading = yaw
  return (g: Journey, dt: number, progress: number) => {
    root.visible = dist(origin, g.pos) < 43
    if (!root.visible) return
    const u = g.time + offset,
      near = dist(origin, g.pos) < 10
    const wave = sin(u * 1.71),
      nod = sin(u * 1.27)
    let stride = 0,
      look = 0,
      lean = 0,
      walk = 0
    if (job === 'child') {
      root.position.z = -60.2 + progress * 9.65
      root.position.x = x + 0.12 * sin(progress * PI)
      const velocity = sin(g.time * 0.47)
      const target = velocity > 0 ? 2.78 : 0.24
      heading += delta(heading, target) * (1 - Math.exp(-dt * 8))
      root.rotation.y = heading
      stride = smooth(abs(velocity) * 1.77)
      walk = sin(progress * 58)
      lean = -0.21 * stride - 0.08
      look = 0.23
    } else if (job === 'porter' || job === 'boy') {
      const phase = g.time * (job === 'porter' ? 0.28 : 0.36) + offset
      const travel = sin(phase)
      root.position.z = origin.z + travel * 4.4
      const headingTo = cos(phase) > 0 ? PI : 0
      heading += delta(heading, headingTo) * (1 - Math.exp(-dt * 4.7))
      root.rotation.y = heading
      stride = smooth(abs(cos(phase)) * 1.18)
      walk = sin(travel * 26)
      lean = -0.109 * stride
    }
    bones[hips].position.y = 0.936 + 0.002 * nod
    bones[body].rotation.x = lean + (older ? -0.108 : 0) + nod * 0.013
    bones[body].rotation.y = 0.067 * walk * stride + 0.035 * wave
    bones[body].rotation.z = 0.025 * sin(u * 1.9) * (job === 'porter' ? 0.42 : 1)
    const follow = near && job !== 'child' && job !== 'porter' && job !== 'boy'
    const aim = delta(root.rotation.y, face(root.position, g.pos))
    const neck = bones[head]
    const gaze =
      job === 'child'
        ? (0.58 + 0.09 * wave) * (sin(g.time * 0.47) > 0 ? -1 : 1)
        : follow
          ? max(-0.82, min(0.82, aim))
          : 0.24 * wave
    neck.rotation.y += (gaze - neck.rotation.y) * (1 - Math.exp(-dt * 5))
    neck.rotation.x = -look + 0.044 * sin(u * 3) + (older ? 0.096 : 0) + (near ? 0.046 : 0)
    let low = 2
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1
      const swing = s * walk * stride
      const leg = (job === 'child' ? 0.55 : 0.34) * swing
      const knee = -max(0, -swing) * (job === 'child' ? 0.74 : 0.39)
      const pitch = min(0, swing) * (job === 'child' ? 0.49 : 0.263)
      bones[legs[i]].rotation.x = leg
      bones[knees[i]].rotation.x = knee
      bones[feet[i]].rotation.x = pitch - leg - knee
      low = min(low, 0.922 - 0.426 * cos(leg) - 0.412 * cos(leg + knee) - 0.084 * cos(pitch) + 0.193 * sin(pitch))
      arm(i, 0.125 - 0.46 * swing, 0.174 + 0.021 * wave, 0.162 + 0.087 * nod)
    }
    bones[hips].position.y -= low
    if (job === 'elder') {
      arm(0, 0.15, 0.15, 0.11)
      arm(1, 0.18, 0.23, 0.41 + 0.12 * nod)
    }
    if (job === 'guard' || job === 'ferryman' || job === 'potter') {
      arm(0, 0.09, 0.26, near ? 1.54 + 0.17 * wave : 0.48)
      if (job === 'guard') arm(1, 0.18, 0.2, 0.51 + 0.11 * wave)
    }
    if (job === 'silk' || job === 'girl' || job === 'kite') arm(0, 0.24, 0.283, 0.96 + 0.11 * nod)
    if (job === 'seller' || job === 'girl' || job === 'kite') {
      const amplitude = near ? 1 : 0.55
      arm(1, 0.45, 0.47 + 0.8 * amplitude + 0.24 * sin(5.4 * u), 0.57 + 0.34 * amplitude)
    }
    if (job === 'tea') {
      arm(0, 0.38 + 0.17 * wave, 0.23, 0.64 + 0.27 * nod)
      arm(1, 0.24, 0.3, 0.64)
      bones[body].rotation.x = -0.1 - 0.066 * wave
      if (!near) neck.rotation.x = -0.16 + 0.031 * nod
    }
    if (job === 'child') {
      arm(0, 0.66 + 0.18 * wave, 0.51, 0.16)
      arm(1, 0.48 + 0.21 * walk, 0.37, 0.16 + 0.27 * stride)
    }
    if (job === 'porter') {
      for (let i = 0; i < 2; i++) arm(i, 0.18, 1.05, 0.76)
    }
    for (const handle of handParents) {
      handle.quaternion
        .copy(bones[body].quaternion)
        .multiply(bones[arms[0]].quaternion)
        .multiply(bones[elbows[0]].quaternion)
        .invert()
    }
    if (wheelId >= 0) bones[wheelId].rotation.z = g.time * 4.17
  }
}

function table(f: Form, w: number, z: number, height: number) {
  f.bevel(0x673e27, 0, height, 0, w, 0.082, z, 0.016)
  const plank = (z + 0.04) / 6
  for (let i = 0; i < 6; i++) {
    const d = (i - 2.5) * plank
    f.bevel(
      [0x96562e, 0xa05d2c, 0x8b502c, 0x93552d, 0x9e5e34, 0x965a35][i],
      0,
      height + 0.041,
      d,
      w + 0.04,
      0.042,
      plank - 0.0027,
      0.007
    )
    for (const side of [-1, 1])
      f.oval(0x4f2a1b, side * (w * 0.5 - 0.088), height + 0.062, d, 0.013, 0.003, 0.013, 7, 3)
  }
  for (const s of [-1, 1]) {
    f.bevel(brown, 0, height - 0.124, s * (z * 0.5 - 0.073), w - 0.16, 0.106, 0.044)
    f.bevel(0xad713c, 0, height - 0.126, s * (z * 0.5 - 0.048), w - 0.199, 0.014, 0.01, 0.0018)
    for (const r of [-1, 1]) {
      const x = (w * 0.5 - 0.12) * s,
        y = (z * 0.5 - 0.098) * r
      f.bevel(brown, x, height * 0.5, y, 0.106, height, 0.106)
      f.bevel(0xb5793d, x, 0.092, y, 0.111, 0.051, 0.111, 0.006)
      f.rod(brown, [x, height - 0.337, y], [x - 0.261 * s, height - 0.083, y], 0.026, 0.04)
    }
  }
}
function trim(f: Form, x: number, z: number, y: number, r: number, c: number, width = 0.0045) {
  f.loft(
    c,
    x,
    z,
    [
      [y - width * 0.5, r],
      [y + width * 0.5, r],
    ],
    29,
    0,
    true
  )
}
function teacup(f: Form, x: number, h: number, z: number, dyed: number, pattern: number) {
  // 盏口、盏心和茶汤分别放样。釉色按两只杯子调换，旧友的青瓷有一道金边。
  f.loft(
    dyed,
    x,
    z,
    [
      [h - 0.018, 0.114],
      [h - 0.014, 0.141],
      [h - 0.008, 0.164],
      [h + 0.003, 0.174],
      [h + 0.008, 0.171],
      [h + 0.006, 0.154],
      [h, 0.126],
      [h, 0.077],
    ],
    31
  )
  trim(f, x, z, h + 0.006, 0.174, 0xd4a25d, 0.0035)
  trim(f, x, z, h + 0.001, 0.135, pattern, 0.003)
  f.loft(
    dyed,
    x,
    z,
    [
      [h, 0.054],
      [h + 0.004, 0.057],
      [h + 0.021, 0.055],
      [h + 0.024, 0.076],
      [h + 0.034, 0.09],
      [h + 0.052, 0.104],
      [h + 0.083, 0.118],
      [h + 0.096, 0.126],
      [h + 0.099, 0.127],
      [h + 0.101, 0.123],
      [h + 0.099, 0.121],
      [h + 0.085, 0.114],
      [h + 0.054, 0.097],
      [h + 0.035, 0.083],
    ],
    32,
    0,
    true
  )
  trim(f, x, z, h + 0.1, 0.126, 0xe5bd76, 0.0037)
  trim(f, x, z, h + 0.038, 0.096, pattern, 0.0041)
  trim(f, x, z, h + 0.089, 0.123, pattern, 0.0032)
  for (let i = 0; i < 9; i++) {
    const a = (tau * i) / 9
    const p = (a: number, r: number, y: number): Point => [x + r * sin(a), h + y, z + r * cos(a)]
    const stem = p(a, 0.111, 0.064)
    f.rod(pattern, p(a - 0.081, 0.105, 0.051), p(a + 0.084, 0.117, 0.077), 0.00185, 0.00177, 4)
    f.rod(pattern, stem, p(a - 0.056, 0.117, 0.077), 0.0021, 0.0017, 4)
    f.oval(0xcb9a45, ...p(a + 0.134, 0.112, 0.065), 0.0031, 0.0031, 0.0031, 5, 3)
  }
  f.loft(
    0xb36728,
    x,
    z,
    [
      [h + 0.075, 0.108],
      [h + 0.079, 0.11],
      [h + 0.082, 0.1104],
    ],
    32
  )
  trim(f, x, z, h + 0.083, 0.107, 0xe29936, 0.0017)
  for (let i = 0; i < 4; i++) {
    const a = i * 1.621,
      r = 0.046 + i * 0.008
    const x0 = x + r * sin(a),
      z0 = z + r * cos(a)
    f.rod(
      i % 2 ? 0x593a18 : 0x76722f,
      [x0, h + 0.0838, z0],
      [x0 + 0.032 * sin(a + 2.2), h + 0.0834, z0 + 0.032 * cos(a + 2.2)],
      0.0034,
      0.0006,
      5
    )
  }
}

function kettle(f: Form, x: number, z: number) {
  const celadon = 0x76a69d,
    slate = 0x244d5d
  f.loft(
    0x2d2525,
    x,
    z,
    [
      [0.792, 0.146],
      [0.803, 0.173],
      [0.839, 0.182],
      [0.924, 0.161],
      [1.027, 0.183],
      [1.051, 0.193],
    ],
    24
  )
  for (const [y, r] of [
    [0.809, 0.181],
    [0.829, 0.184],
    [1.023, 0.187],
    [1.05, 0.197],
  ])
    trim(f, x, z, y, r, 0xaf7739, 0.012)
  for (let i = 0; i < 19; i++) {
    const a = (tau * i) / 19
    const p = (r: number, y: number): Point => [x + r * sin(a), y, z + r * cos(a)]
    f.rod(0xa86435, p(0.176, 0.839), p(0.187, 1.021), 0.006, 0.006, 5)
    f.rod(0xeb6224, p(0.17, 0.899), p(0.176, 0.964), 0.009, 0.006, 7)
    f.oval(0xd2944f, ...p(0.184, 0.991), 0.007, 0.008, 0.007, 6, 4)
  }
  f.loft(
    0xb7491f,
    x,
    z,
    [
      [1.049, 0.178],
      [1.061, 0.178],
    ],
    24
  )
  f.loft(
    celadon,
    x,
    z,
    [
      [1.055, 0.126],
      [1.061, 0.14],
      [1.082, 0.169],
      [1.103, 0.187],
      [1.14, 0.196],
      [1.174, 0.195],
      [1.219, 0.173],
      [1.248, 0.136],
      [1.261, 0.121],
      [1.274, 0.124],
      [1.28, 0.116],
    ],
    32
  )
  for (const [y, r] of [
    [1.072, 0.16],
    [1.201, 0.186],
    [1.242, 0.147],
    [1.275, 0.125],
  ])
    trim(f, x, z, y, r, slate, 0.005)
  for (let i = 0; i < 14; i++) {
    const a = (tau * i) / 14,
      p = (t: number, r: number, y: number): Point => [x + r * sin(t), y, z + r * cos(t)]
    f.rod(slate, p(a - 0.081, 0.193, 1.116), p(a + 0.082, 0.197, 1.16), 0.0033, 0.0038, 5)
    f.rod(slate, p(a + 0.082, 0.197, 1.16), p(a, 0.191, 1.19), 0.0038, 0.0025, 5)
    f.rod(0xe4c97d, p(a, 0.198, 1.141), p(a - 0.066, 0.194, 1.182), 0.0028, 0.0055, 5)
  }
  f.loft(
    cream,
    x,
    z,
    [
      [1.279, 0.127],
      [1.283, 0.132],
      [1.291, 0.124],
      [1.309, 0.084],
      [1.316, 0.042],
    ],
    26
  )
  trim(f, x, z, 1.285, 0.133, 0xcaa462)
  f.oval(slate, x, 1.337, z, 0.031, 0.024, 0.031, 12, 6)
  f.loft(
    0xc5984f,
    x,
    z,
    [
      [1.309, 0.039],
      [1.32, 0.025],
    ],
    19
  )
  // 弯流壶嘴与空心深色开口。
  const spout: Point[] = [
    [x + 0.12, 1.122, z],
    [x + 0.213, 1.135, z],
    [x + 0.252, 1.179, z],
    [x + 0.274, 1.235, z],
    [x + 0.31, 1.258, z],
    [x + 0.332, 1.268, z],
  ]
  const widths = [0.066, 0.05, 0.041, 0.034, 0.033, 0.038]
  for (let i = 1; i < spout.length; i++) {
    f.rod(celadon, spout[i - 1], spout[i], widths[i - 1], widths[i], 12)
    if (i < 5) f.oval(celadon, ...spout[i], widths[i] * 0.98, widths[i] * 0.98, widths[i] * 0.99, 11, 6)
  }
  f.rod(slate, spout[5], [x + 0.34, 1.273, z], 0.039, 0.04, 13)
  f.rod(0x191e22, [x + 0.34, 1.273, z], [x + 0.343, 1.275, z], 0.029, 0.029, 13)
  for (const s of [-1, 1]) {
    f.oval(slate, x + s * 0.142, 1.24, z, 0.027, 0.027, 0.027)
    f.oval(0xc48b4a, x + s * 0.162, 1.242, z, 0.018, 0.019, 0.019)
  }
  for (let i = 0; i < 24; i++) {
    const p = (t: number): Point => [x + 0.157 * cos(t), 1.237 + 0.239 * sin(t), z]
    f.rod(
      i % 2 && i > 6 && i < 18 ? 0x9e6b33 : 0x67432b,
      p((PI * i) / 24),
      p((PI * (i + 1)) / 24),
      0.015,
      0.015,
      8
    )
  }
}

function shop(parent: T.Group) {
  const root = new T.Group()
  root.position.copy(P(16.34, 110.84))
  root.rotation.y = 1.237
  root.name = '青梧茶馆'
  parent.add(root)
  const wood = new Form()
  table(wood, 2.74, 0.934, 0.732)
  for (const s of [-1, 1]) {
    wood.bevel(brown, s * 0.62, 0.382, -0.937, 0.604, 0.08, 0.384)
    for (const j of [-1, 1]) wood.bevel(brown, s * 0.62 + 0.2 * j, 0.191, -0.937, 0.068, 0.382, 0.283)
  }
  wood.bevel(0x6e2420, 0.282, 0.811, 0, 1.11, 0.035, 0.673, 0.011)
  for (const s of [-1, 1]) {
    wood.bevel(0x823125, 0.282, 0.839, s * 0.322, 1.103, 0.029, 0.027, 0.005)
    wood.bevel(0xce8a46, 0.282, 0.853, s * 0.322, 1.09, 0.004, 0.009, 0.001)
    wood.bevel(0x823125, 0.282 + 0.535 * s, 0.84, 0, 0.029, 0.03, 0.626, 0.005)
    for (const d of [-1, 1]) {
      wood.bevel(0xc49153, 0.282 + 0.534 * s, 0.852, d * 0.31, 0.046, 0.011, 0.039, 0.004)
      wood.oval(0x4b3422, 0.282 + 0.534 * s, 0.86, d * 0.31, 0.007, 0.004, 0.007, 6, 3)
    }
  }
  wood.add(root, 'timber')
  const f = new Form()
  kettle(f, -0.868, 0.018)
  teacup(f, 0.045, 0.848, -0.024, cream, 0x356374)
  for (let i = 0; i < 3; i++) {
    const y = 0.796 + i * 0.049
    f.loft(
      jadeColor,
      1.019,
      0.084,
      [
        [y, 0.119],
        [y + 0.007, 0.124],
        [y + 0.04, 0.106],
        [y + 0.077, 0.081],
        [y + 0.083, 0.056],
        [y + 0.094, 0.056],
      ],
      26
    )
    trim(f, 1.019, 0.084, y + 0.007, 0.125, 0xbf9b59)
    trim(f, 1.019, 0.084, y + 0.085, 0.058, 0x274a51)
    f.oval(0x325b5e, 1.019, y + 0.094, 0.084, 0.039, 0.002, 0.039, 17, 3)
  }
  // 小碟里的桂花糕和竹夹。
  f.loft(
    cream,
    -0.472,
    -0.184,
    [
      [0.792, 0.133],
      [0.809, 0.156],
      [0.817, 0.163],
    ],
    25
  )
  trim(f, -0.472, -0.184, 0.817, 0.163, 0x435854, 0.0035)
  for (let j = 0; j < 3; j++) {
    const x = -0.472 + 0.063 * sin((j * tau) / 3),
      z = -0.184 + 0.062 * cos((j * tau) / 3)
    f.loft(
      0xd99742,
      x,
      z,
      [
        [0.815, 0.051],
        [0.827, 0.054],
        [0.87, 0.052],
        [0.88, 0.047],
      ],
      18,
      0.129
    )
    for (let i = 0; i < 5; i++)
      f.oval(
        0xfbcc65,
        x + 0.017 * sin((i * tau) / 5),
        0.881,
        z + 0.017 * cos((i * tau) / 5),
        0.011,
        0.005,
        0.011,
        6,
        3
      )
  }
  for (const h of [0, 0.04]) f.rod(straw, [-0.6, 0.806, 0.224 + h], [-0.287, 0.807, 0.295 + h], 0.006, 0.009)
  f.add(root, 'porcelain')
  const second = new Form()
  teacup(second, 0.55, 0.848, 0.037, 0x709e99, 0x214659)
  const extra = second.add(root, 'porcelain')
  const steam = new T.Group()
  root.add(steam)
  const mist = new T.MeshBasicMaterial({ color: 0xfff2d6, transparent: true, opacity: 0.21, depthWrite: false })
  const wisps = Array.from({ length: 9 }, (_, i) => {
    const curve = new T.CatmullRomCurve3([
      V3(),
      V3(0.015, 0.087, 0.011),
      V3(-0.012, 0.16, 0.0),
      V3(0.041, 0.246, -0.018),
    ])
    const m = new T.Mesh(new T.TubeGeometry(curve, 14, i < 3 ? 0.0048 : 0.0036, 5), mist)
    if (i < 3) m.position.set(-0.53, 1.27, 0.018)
    else if (i < 6) m.position.set(0.02 + 0.024 * (i - 3), 0.935, -0.024)
    else m.position.set(0.513 + 0.023 * (i - 6), 0.935, 0.034)
    steam.add(m)
    return m
  })
  return (g: Journey) => {
    root.visible = abs(g.d - 111) < 41
    extra.visible = !!g.f.shade
    steam.visible = abs(g.d - 111) < 14
    if (!steam.visible) return
    for (const [i, a] of wisps.entries()) {
      a.visible = i < 6 || extra.visible
      a.scale.set(
        0.7 + 0.2 * sin(g.time * 3 + i),
        (0.83 + 0.29 * sin(g.time * 2 + i)) * (i < 3 ? 1.21 : 0.73),
        0.93
      )
      a.rotation.y = g.time * 1.1 + 1.33 * i
    }
  }
}

const jadeColor = 0x629788
function market(parent: T.Group) {
  const scene = new T.Group()
  parent.add(scene)
  scene.position.copy(P(5.36, 123.42))
  scene.rotation.y = -1.29
  scene.name = '果摊'
  const f = new Form(),
    wood = new Form()
  table(wood, 2.52, 0.96, 0.692)
  for (let j = -2; j <= 2; j++)
    basket(f, 0.477 * j, 0.749, 0, [0x96b450, 0xb53b1e, 0xf0931b, 0x75ac45, 0xd13926][j + 2])
  for (const s of [-1, 1]) {
    wood.rod(tan, [1.36 * s, 0.01, 0.42], [1.36 * s, 2.72, 0.42], 0.043)
    wood.rod(brown, [1.36 * s, 2.24, 0.42], [1.36 * s, 2.42, -0.59], 0.037)
    wood.rod(tan, [1.227 * s, 2.412, -0.59], [1.227 * s, 2.35, -0.511], 0.011)
    lantern(f, s * 1.227, 2.36, -0.511)
  }
  wood.rod(tan, [-1.423, 2.41, -0.59], [1.423, 2.41, -0.59], 0.04)
  for (let i = 0; i < 11; i++) {
    const a = i * 0.26 - 1.432,
      b = a + 0.26,
      c = i % 2 ? 0x26544c : 0x356760
    f.face(
      f.vert(a, 2.41, -0.63, c),
      f.vert(b, 2.41, -0.63, c),
      f.vert(b, 2.724, 0.471, c),
      f.vert(a, 2.724, 0.471, c)
    )
    f.face(
      f.vert(a, 2.41, -0.63, c),
      f.vert(b, 2.41, -0.63, c),
      f.vert(b, 2.24, -0.64, c),
      f.vert(a, 2.24, -0.64, c)
    )
    const mid = (a + b) * 0.5
    f.bevel(gold, mid, 2.251, -0.643, 0.259, 0.021, 0.013)
    for (const s of [-1, 1]) {
      f.rod(0xd8b675, [mid, 2.38, -0.64], [mid + 0.043 * s, 2.335, -0.642], 0.0045, 0.003, 4)
      f.rod(0xd8b675, [mid, 2.29, -0.644], [mid + 0.043 * s, 2.335, -0.642], 0.0045, 0.003, 4)
    }
    f.oval(0xe9b34d, mid, 2.335, -0.644, 0.013, 0.014, 0.006, 6, 3)
  }
  basket(f, 1.54, 0.02, -0.19, 0x7d9948)
  wood.add(scene, 'timber')
  f.add(scene, 'linen')
  return (g: Journey) => {
    scene.visible = abs(g.d - 123) < 40
  }
}
export function paperBoat(parent: T.Group, tint: number, ink: number) {
  const f = new Form()
  const panel = (c: number, ...pts: Point[]) => {
    const k = pts.map((p) => f.vert(...p, c))
    f.face(k[0], k[1], k[2], k[3])
  }
  const high: Point = [0, 0.323, -0.017]
  const paper = 0xfff5d7
  for (const s of [-1, 1]) {
    const edge: Point = [s * 0.185, 0.137, 0],
      fold: Point = [s * 0.113, 0.107, 0]
    const low: Point = [s * 0.056, -0.008, 0]
    for (const end of [-1, 1]) {
      const bow: Point = [0, 0.191, 0.447 * end],
        base: Point = [0, -0.003, 0.298 * end]
      const seam: Point = [0, 0.1, 0.248 * end]
      panel(tint, bow, edge, low)
      panel(0xd3a572, bow, low, base)
      panel(0xe1bf87, bow, fold, edge)
      panel(0xc08d4b, bow, seam, fold)
      panel(end === 1 ? paper : 0xf8dfb9, seam, fold, high)
      f.rod(ink, bow, edge, 0.004, 0.004, 4)
      f.rod(0xb58945, seam, high, 0.002, 0.002, 4)
      f.rod(0xffefc7, high, fold, 0.0022, 0.0022, 4)
      f.rod(0xfff8d8, bow, low, 0.0016, 0.0017, 4)
      // 舷侧小印和折痕。两艘纸舟的分色与孩子衣服上的印记呼应。
      const stamp = (u: number, v: number): Point => [
        (1 - u - v) * bow[0] + u * edge[0] + v * low[0] + 0.002 * s,
        (1 - u - v) * bow[1] + u * edge[1] + v * low[1],
        (1 - u - v) * bow[2],
      ]
      if (end * s < 0) {
        panel(ink, stamp(0.52, 0.058), stamp(0.68, 0.059), stamp(0.568, 0.245), stamp(0.409, 0.243))
        f.rod(paper, stamp(0.548, 0.091), stamp(0.458, 0.208), 0.0028, 0.0034, 4)
      }
    }
  }
  return f.add(parent, 'page')
}

// 局部水面采用连续法线、浅滩色和拱桥投影。船身坐标决定阴影、涟漪与尾流。
function canal(parent: T.Group) {
  const settings = { clock: { value: 0 }, boat0: { value: V3() }, boat1: { value: V3() } }
  const glass = new T.ShaderMaterial({
    uniforms: settings,
    side: T.DoubleSide,
    vertexShader: `
      varying vec3 wpos;
      varying vec2 channel;
      uniform float clock;
      void main(){
        vec3 p=position;
        channel=vec2(p.x,-p.y);
        p.z+=.0034*sin(p.y*8.3+clock*2.1)+.0021*sin(p.x*17.+p.y*9.-clock*2.5);
        vec4 w=modelMatrix*vec4(p,1.);
        wpos=w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `
      uniform float clock;
      uniform vec3 boat0;
      uniform vec3 boat1;
      varying vec2 channel;
      varying vec3 wpos;
      float hash(vec2 v){
        vec3 p=fract(v.xyx*vec3(.0943,.1029,.0975));
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float noise(vec2 p){
        vec2 a=floor(p),u=fract(p);
        u=u*u*(3.-2.*u);
        return mix(mix(hash(a),hash(a+vec2(1,0)),u.x),mix(hash(a+vec2(0,1)),hash(a+1.),u.x),u.y);
      }
      vec2 wake(vec3 boat){
        vec2 d=channel-boat.xz;
        float l=length(d*vec2(1.,.47));
        float rim=sin(61.*l-clock*6.1);
        float ripple=smoothstep(.58,1.,rim)*(1.-smoothstep(.11,.58,l));
        return vec2(ripple,1.-smoothstep(.01,.198,l))*boat.y;
      }
      void main(){
        vec2 p=channel;
        vec2 a=vec2(.15*clock,-clock*.203);
        float streams=noise(p*vec2(4.,9.4)+a);
        float shimmer=noise(p*vec2(8.,21.)+streams+a*2.7);
        float drift=noise(p*vec2(2.,4.)-a*.79);
        float wave=sin(5.1*p.x+21.*p.y+clock*1.7+6.*drift)+shimmer;
        vec2 ring=wake(boat0)+wake(boat1);
        vec3 eye=normalize(cameraPosition-wpos);
        vec3 n=normalize(vec3((streams-.48)*.34,.98,.086*wave+.22*(shimmer-.51)+.08*ring.x));
        float fres=pow(1.-clamp(dot(eye,n),0.,1.),3.);
        vec3 sun=normalize(vec3(-.42,.54,-.72));
        float glint=pow(max(dot(n,normalize(eye+sun)),0.),96.);
        vec3 deep=vec3(.014,.122,.142);
        vec3 shallow=vec3(.062,.312,.286);
        vec3 sky=vec3(.27,.515,.65);
        vec3 col=mix(deep,shallow,.19+.47*streams+.26*drift);
        col=mix(col,sky*(.75+.38*drift),.18+.51*fres);
        col+=vec3(.084,.14,.119)*(1.-smoothstep(.04,.28,abs(.61*wave+.55-shimmer)))*.46;
        col+=vec3(1.,.88,.53)*(.65*glint+.21*smoothstep(.81,.986,shimmer));
        col+=vec3(.215,.333,.318)*ring.x;
        float edge=smoothstep(.48,.773,abs(p.x));
        float bridge=1.-smoothstep(.34,.816,abs(p.y-.68+(.5-shimmer)*.123));
        col*=1.-.63*min(1.,ring.y);
        col*=1.-.56*bridge;
        col*=1.-.54*edge;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(1.49, 11.13, 19, 98), glass)
  mesh.rotation.x = -PI / 2
  mesh.position.y = 0.059
  parent.add(mesh)
  return (t: number, boats: T.Object3D[]) => {
    settings.clock.value = t
    for (const [i, k] of [settings.boat0, settings.boat1].entries()) {
      const obj = boats[i]
      k.value.set(obj.position.x, obj.visible ? 1 : 0, obj.position.z)
    }
  }
}

function waterway(parent: T.Group) {
  const root = new T.Group()
  parent.add(root)
  root.position.copy(P(-0.71, 55.5))
  root.name = '纸船过桥'
  const stone = new Form(),
    f = new Form(),
    green = new Form(),
    rand = randomSeed(1887)
  const flow = canal(root)
  // 石栏做逐段倒角和不同风化色，桥台用错缝条石承接拱面，保持路口通行。
  const rock = [0x788184, 0x778285, 0x738181, 0x5d6a72, 0x837f77]
  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const z = (i - 7.5) * 0.692
      stone.bevel(
        rock[Math.floor(rand() * rock.length)],
        0.79 * s,
        0.056,
        z,
        0.207,
        0.118 + rand() * 0.018,
        0.688,
        0.021
      )
      stone.bevel(0x576361, 0.69 * s, 0.045, z, 0.047, 0.072, 0.669, 0.01)
      if (i % 4 === 0) {
        stone.bevel(0xb9a580, 0.79 * s, 0.117, z, 0.202, 0.036, 0.069, 0.006)
        stone.oval(0x67665e, 0.79 * s, 0.136, z, 0.018, 0.005, 0.018, 7, 3)
      }
      if (i % 2 !== 0) {
        for (let j = 0; j < 7; j++) {
          const x = s * (0.887 + 0.095 * rand()),
            h = 0.081 + rand() * 0.15,
            k = z + rand() * 0.192
          green.rod(
            j % 2 === 0 ? 0x779052 : 0xa2a15b,
            [x, 0.008, k],
            [x + s * (0.044 - rand() * 0.09), h, k + rand() * 0.081],
            0.013,
            0.001,
            4
          )
          if (j % 3 === 0) stone.oval(0x7f8178, x, 0.018, k, 0.069, 0.028, 0.053, 6, 3)
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      stone.bevel(rock[(i + 2) % 4], s * 0.916, 0.08 + 0.124 * i, 0.68, 0.356, 0.128, 1.16, 0.025)
      stone.bevel(0x5e6b6b, s * 0.916, 0.113 + 0.124 * i, 0.68, 0.372, 0.017, 1.18, 0.003)
    }
    stone.bevel(0x9e9991, s * 0.916, 0.475, 0.68, 0.394, 0.069, 1.257, 0.016)
    for (const d of [-1, 1]) {
      const z = 0.68 + d * 0.494
      f.bevel(brown, s * 0.953, 0.669, z, 0.106, 0.398, 0.108, 0.013)
      f.bevel(0x412b22, s * 0.953, 0.83, z, 0.128, 0.089, 0.13, 0.011)
      f.oval(0xbc8143, s * 0.953, 0.916, z, 0.065, 0.079, 0.064, 10, 7)
      for (const y of [0.562, 0.807, 0.864]) f.bevel(0xc29958, s * 0.953, y, z, 0.137, 0.018, 0.137, 0.005)
    }
    stone.bevel(0x838689, 0, 0.055, s * 5.58, 1.789, 0.12, 0.162, 0.026)
  }
  for (let k = -6; k <= 6; k++) {
    const x = k * 0.157,
      h = 0.659 - 0.138 * (k / 6) ** 2
    f.bevel(k % 2 ? 0x9e6035 : 0x885232, x, h, 0.68, 0.153, 0.091, 1.046, 0.012)
    for (const d of [-1, 1]) {
      const z = 0.68 + d * 0.478
      f.oval(0x422e24, x, h + 0.046, z, 0.018, 0.004, 0.018, 7, 3)
      if (k > -6) {
        const prev = 0.659 - 0.138 * ((k - 1) / 6) ** 2
        f.rod(0x643522, [x - 0.157, prev + 0.32, z], [x, h + 0.32, z], 0.037, 0.037, 9)
        f.rod(0x976040, [x - 0.157, prev + 0.112, z], [x, h + 0.112, z], 0.019, 0.019, 7)
        f.rod(0x4a2e26, [x - 0.157, prev - 0.093, z], [x, h - 0.093, z], 0.063, 0.063, 7)
      }
      if (k % 2 === 0) {
        f.bevel(0x66351f, x, h + 0.178, z, 0.051, 0.332, 0.048, 0.009)
        f.bevel(0xc2914a, x, h + 0.286, z, 0.056, 0.026, 0.055, 0.005)
      }
    }
  }
  f.add(root, 'timber')
  stone.add(root, 'paving')
  green.add(root, 'linen')
  const boats = [paperBoat(root, 0xffedce, 0x9f412e), paperBoat(root, 0xfbdba9, 0x386f74)]
  const leaves = new Form()
  for (let i = 0; i < 33; i++) {
    const x = (rand() - 0.5) * 1.22,
      z = (rand() - 0.5) * 10.5,
      r = 0.024 + rand() * 0.043,
      a = rand() * tau
    const h = 0.067 + rand() * 0.006
    const start = leaves.vert(x, h, z, 0x8b5721)
    for (let j = 0; j <= 6; j++) {
      const b = a + (j / 6 - 0.5) * 2.63
      const rr = j === 3 ? 0.61 * r : r
      const k = leaves.vert(x + rr * sin(b), h + 0.002 * sin(j), z + rr * cos(b), i % 2 ? 0xf4aa24 : 0xe8c650)
      if (j) leaves.face(start, k - 1, k)
    }
    leaves.rod(0xbd753c, [x, h, z], [x - 0.041 * sin(a), h, z - 0.041 * cos(a)], 0.0023, 0.0012, 4)
  }
  const drift = leaves.add(root)
  const ripples = Array.from({ length: 8 }, (_, i) => {
    const ring = new T.Mesh(
      new T.RingGeometry(0.113, 0.118, 30),
      new T.MeshBasicMaterial({
        color: 0xf8dfae,
        transparent: true,
        opacity: 0.37,
        side: T.DoubleSide,
        depthWrite: false,
        forceSinglePass: true,
      })
    )
    ring.rotation.x = -PI / 2
    root.add(ring)
    return ring
  })
  return (g: Journey, u: number) => {
    root.visible = abs(g.d - 55) < 39
    if (!root.visible) return
    for (const [i, b] of boats.entries()) {
      b.visible = i === 0 || !!g.f.boat
      b.position.set(
        (g.f.boat ? (i ? -0.308 : 0.308) : 0) + 0.057 * sin(g.time * 1.374 + i),
        0.053 + 0.0048 * sin(g.time * 2.8 + i),
        -4.84 + u * 9.65 + 0.117 * i
      )
      b.rotation.set(0.027 * sin(g.time * 2.2 + i), 0.109 * cos(g.time * 0.8 + i), 0.074 * cos(g.time * 3 + i))
    }
    flow(g.time, boats)
    drift.position.x = 0.046 * sin(g.time * 0.73)
    drift.position.z = 0.18 * sin(g.time * 0.57)
    for (const [i, k] of ripples.entries()) {
      const n = i % 2,
        boat = boats[n],
        age = (g.time * 0.79 + i * 0.138) % 1
      k.visible = boat.visible
      k.position.set(boat.position.x, 0.067, boat.position.z - 0.68 * age * sin(g.time * 0.47))
      k.scale.set(0.54 + age * 1.86, 1.36 + age * 2.6, 1)
      k.material.opacity = (1 - age) * 0.32
    }
  }
}

const population: Person[] = [
  { kind: 'seller', x: 4.54, d: 123.59, yaw: -1.29, scale: 0.95, dye: 0x225d4f, trim: 0xdaa04c },
  { kind: 'girl', x: 8.22, d: 121.63, yaw: 0.63, scale: 0.71, dye: 0xbd5442, trim: 0xfab452 },
  { kind: 'porter', x: 15.55, d: 127.36, yaw: 0, scale: 0.997, dye: 0x354c6b, trim: 0xc48346 },
  { kind: 'tea', x: 17.19, d: 110.51, yaw: 1.237, scale: 0.937, dye: 0x943847, trim: 0x527666 },
  { kind: 'elder', x: 6.03, d: 100.83, yaw: -1.21, scale: 0.99, dye: 0x67725e, trim: 0x906848 },
  { kind: 'kite', x: 6.26, d: 98.68, yaw: -0.87, scale: 0.676, dye: 0xc0782c, trim: 0xb13324 },
  { kind: 'silk', x: 16.68, d: 86.69, yaw: 1.12, scale: 0.953, dye: 0x49867e, trim: 0xe0a158 },
  { kind: 'boy', x: 7.17, d: 84.48, yaw: 0, scale: 0.804, dye: 0x874459, trim: 0x63804b },
  { kind: 'potter', x: 1.38, d: 69.27, yaw: -0.98, scale: 1.035, dye: 0x74798d, trim: 0x974527 },
  { kind: 'child', x: 0.783, d: 55.64, yaw: 2.78, scale: 0.656, dye: 0xc83520, trim: 0xeaa949 },
  { kind: 'guard', x: 6.51, d: 44.21, yaw: 0.932, scale: 1.05, dye: 0x25636d, trim: 0xc44729 },
  { kind: 'girl', x: 5.19, d: 41.82, yaw: 0.723, scale: 0.646, dye: 0x705e9b, trim: 0xeda952 },
  { kind: 'silk', x: -3.8, d: 35.18, yaw: -1.21, scale: 0.96, dye: 0x9f6278, trim: 0x627f77 },
  { kind: 'ferryman', x: 2.79, d: 13.62, yaw: 1.012, scale: 1.04, dye: 0x4f6759, trim: 0xba8051 },
  { kind: 'elder', x: -2.86, d: 15.18, yaw: -1.034, scale: 0.959, dye: 0x765242, trim: 0x675046 },
]

export function createLocals(scene: T.Scene, prepare?: (asset: T.Group) => void) {
  const district = new T.Group()
  district.name = '人间烟火'
  district.visible = false
  scene.add(district)
  // 无需在开场构建结局人物，等古钟吊起、玩家仍在楼顶时预备。
  let folk: ReturnType<typeof citizen>[] = []
  let primed = false
  let counter: ReturnType<typeof shop> | undefined
  let stall: ReturnType<typeof market> | undefined
  let stream: ReturnType<typeof waterway> | undefined
  return (g: Journey, dt: number) => {
    district.visible = g.restored
    if (!g.restored && !g.f.hoist) return
    if (!counter) {
      counter = shop(district)
      stall = market(district)
      stream = waterway(district)
    }
    const count = g.restored ? population.length : min(folk.length + 1, population.length)
    for (let i = folk.length; i < count; i++) folk.push(citizen(population[i], district))
    if (!primed && folk.length === population.length) {
      primed = true
      if (!g.restored) prepare?.(district)
    }
    if (!g.restored) return
    const progress = 0.5 - 0.5 * cos(g.time * 0.47)
    counter(g)
    stall!(g)
    stream!(g, progress)
    for (const pose of folk) pose(g, dt, progress)
  }
}
