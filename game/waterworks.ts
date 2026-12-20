import * as T from 'three'
import { P, V, clamp } from './core'
import { grain } from './finish'
import { marketCanal } from './city'
import { paperBoat } from './locals'
import { sites, type Journey } from './journey'

type XYZ = [number, number, number]
type Knot = [number, number, number, number]
type Pivot = XYZ | T.Quaternion
const { sin, cos, PI, abs, min, max, floor, round } = Math,
  TAU = PI * 2
const v = (a: XYZ) => new V(...a)
const axis = new V(0, 1, 0)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
function smooth(t: number) {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}
const COPPER = 0xb3783d,
  DARK = 0x49372a,
  BRIGHT = 0xf5bf63,
  WEAR = 0xe4a348,
  GOLD = 0xffdb8b
const BRONZE = 0x82603c,
  RUST = 0x3c766c,
  AGED = 0x284845,
  SHADOW = 0x141a21
const JADE = 0x53e1d2,
  IVORY = 0xf7dfaa,
  RED = 0xc33d1c,
  REED = 0x816232,
  WOOD = 0x713419

function random(seed: number) {
  return (a = 0, b = 1) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return a + ((b - a) * seed) / 4294967296
  }
}
function group(parent: T.Object3D, name: string, x = 0, y = 0, z = 0) {
  const object = new T.Group()
  object.name = name
  object.position.set(x, y, z)
  parent.add(object)
  return object
}
function piece<M extends T.Material>(parent: T.Object3D, geo: T.BufferGeometry, mat: M, cast = false) {
  const node = new T.Mesh(geo, mat)
  node.castShadow = cast
  node.receiveShadow = cast
  parent.add(node)
  return node
}

// 造型期间保留各零件的局部坐标，用顶点色标记氧化铜、鎏金和自发光。
// 合并后每种材质只绘制一次，转动机关时不重建几何。
class Cast {
  private p: number[] = []
  private n: number[] = []
  private t: number[] = []
  private c: number[] = []
  private i: number[] = []
  private l: number[] = []
  put(
    g: T.BufferGeometry,
    tint: number,
    at: XYZ = [0, 0, 0],
    scale: XYZ = [1, 1, 1],
    spin?: Pivot,
    emission = 0,
    repeat: XYZ = [1, 1, 0]
  ) {
    const m = new T.Matrix4(),
      q = spin instanceof T.Quaternion ? spin : new T.Quaternion()
    if (spin && Array.isArray(spin)) q.setFromEuler(new T.Euler(...spin, 'YXZ'))
    m.compose(v(at), q, v(scale))
    const norm = new T.Matrix3().getNormalMatrix(m),
      u = new V(),
      n = new V()
    const start = this.p.length / 3,
      col = new T.Color(tint)
    const pos = g.getAttribute('position'),
      normal = g.getAttribute('normal'),
      tex = g.getAttribute('uv')
    for (let j = 0; j < pos.count; j++) {
      u.fromBufferAttribute(pos, j).applyMatrix4(m)
      n.fromBufferAttribute(normal, j).applyMatrix3(norm).normalize()
      this.p.push(u.x, u.y, u.z)
      this.n.push(n.x, n.y, n.z)
      this.t.push(tex.getX(j) * repeat[0] + repeat[2], tex.getY(j) * repeat[1])
      this.c.push(col.r, col.g, col.b)
      this.l.push(emission)
    }
    if (g.index) {
      for (let j = 0; j < g.index.count; j++) this.i.push(start + g.index.getX(j))
    } else for (let j = 0; j < pos.count; j++) this.i.push(start + j)
  }
  box(at: XYZ, w: number, h: number, d: number, c: number, spin?: Pivot, emission = 0, repeat?: XYZ) {
    this.put(cube, c, at, [w, h, d], spin, emission, repeat)
  }
  disk(at: XYZ, top: number, height: number, bottom: number, c: number, count = 16, spin?: Pivot, emission = 0) {
    this.put(new T.CylinderGeometry(top, bottom, height, count), c, at, undefined, spin, emission)
  }
  bead(at: XYZ, w: number, h: number, d: number, c: number, spin?: Pivot, emission = 0, quality = 0) {
    this.put(quality > 0 ? orb : quality < 0 ? knob : egg, c, at, [w, h, d], spin, emission)
  }
  torus(
    at: XYZ,
    radius: number,
    thickness: number,
    c: number,
    spin: Pivot = [-PI / 2, 0, 0],
    sides = 24,
    emission = 0,
    scale?: XYZ
  ) {
    this.put(new T.TorusGeometry(radius, thickness, 6, sides), c, at, scale, spin, emission)
  }
  rod(a: XYZ, b: XYZ, r: number, c: number, r2 = r, count = 7) {
    const dir = v(b).sub(v(a)),
      len = dir.length()
    this.disk(
      v(a).addScaledVector(dir, 0.5).toArray(),
      r2,
      len,
      r,
      c,
      count,
      new T.Quaternion().setFromUnitVectors(axis, dir.normalize())
    )
  }
  panel(points: XYZ[], c: number, emission = 0) {
    const a = v(points[0]),
      n = v(points[1]).sub(a).cross(v(points[2]).sub(a)).normalize()
    const offset = this.p.length / 3,
      col = new T.Color(c)
    points.forEach(([x, y, z], i) => {
      this.p.push(x, y, z)
      this.n.push(n.x, n.y, n.z)
      this.c.push(col.r, col.g, col.b)
      this.l.push(emission)
      this.t.push(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0)
      if (i >= 2) this.i.push(offset, offset + i - 1, offset + i)
    })
  }
  // 圆角收梢的小角、眉须和铸纹，逐段控制截面。
  cord(path: Knot[], tint: number, facets = 6, segments = (path.length - 1) * 3, emission = 0) {
    const curve = new T.CatmullRomCurve3(path.map(([x, y, z]) => new V(x, y, z)))
    const g = new T.TubeGeometry(curve, segments, 1, facets, false)
    const p = g.getAttribute('position'),
      pos = new V()
    for (let j = 0; j <= segments; j++) {
      const u = j / segments,
        a = curve.getPointAt(u),
        s = curve.getUtoTmapping(u, 0) * (path.length - 1)
      const k = min(path.length - 2, floor(s)),
        r = mix(path[k][3], path[k + 1][3], s - k)
      for (let i = 0; i <= facets; i++) {
        const at = j * (facets + 1) + i
        pos.fromBufferAttribute(p, at).sub(a).multiplyScalar(r).add(a)
        p.setXYZ(at, pos.x, pos.y, pos.z)
      }
    }
    this.put(g, tint, undefined, undefined, undefined, emission)
  }
  // 龙吻从后脑至鼻尖的横截面。鼻梁、下颌、口腔分别放样。
  profile(sections: Knot[], c: number, n = 22) {
    const p: number[] = [],
      uv: number[] = [],
      ix: number[] = []
    sections.forEach(([z, y, w, h], j) => {
      for (let i = 0; i <= n; i++) {
        const a = (i * TAU) / n - PI * 0.5,
          k = j * (n + 1) + i
        p.push(w * cos(a), y + h * sin(a), z)
        uv.push(i / n, j / (sections.length - 1))
        if (i < n && j < sections.length - 1) ix.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1)
      }
    })
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setIndex(ix)
    geo.computeVertexNormals()
    this.put(geo, c)
  }
  finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(this.t, 2))
    g.setAttribute('gleam', new T.Float32BufferAttribute(this.l, 1))
    g.setIndex(this.i)
    g.computeBoundingSphere()
    return g
  }
}
const cube = new T.BoxGeometry(),
  orb = new T.SphereGeometry(1, 16, 10),
  egg = new T.SphereGeometry(1, 10, 6),
  knob = new T.SphereGeometry(1, 7, 4)

// 一张平铺噪声图同时给出长波、短波和细小的氧化斑点。
function rippleNoise() {
  const n = 256,
    bytes = new Uint8Array(n * n * 4),
    r = random(289)
  const layer = (width: number) => {
    const data = Float32Array.from({ length: width * width }, () => r())
    const at = (i: number, j: number) => data[(j % width) * width + (i % width)]
    return (u: number, v: number) => {
      const x = u * width,
        y = v * width,
        i = floor(x),
        j = floor(y),
        a = smooth(x - i),
        b = smooth(y - j)
      return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b)
    }
  }
  const wide = layer(6),
    swell = layer(12),
    detail = layer(31),
    tick = layer(73)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = i / n,
        v = j / n,
        k = (j * n + i) * 4,
        t = tick(u, v),
        s = detail(u, v)
      bytes[k] = round(255 * (wide(u, v) * 0.54 + swell(u, v) * 0.26 + s * 0.15 + t * 0.05))
      bytes[k + 1] = round(255 * (s * 0.71 + t * 0.29))
      bytes[k + 2] = round(255 * (t * 0.54 + r() * 0.46))
      bytes[k + 3] = 255
    }
  const tex = new T.DataTexture(bytes, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}

function surfaces() {
  const noise = rippleNoise(),
    timer = { value: 0 }
  const metal = new T.MeshStandardMaterial({
    vertexColors: true,
    map: grain('brass'),
    bumpMap: grain('brass'),
    bumpScale: 0.011,
    metalness: 0.61,
    roughness: 0.41,
    side: T.DoubleSide,
  })
  metal.onBeforeCompile = (s) => {
    s.uniforms.swirls = { value: noise }
    s.vertexShader =
      'attribute float gleam; varying float glowPower;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      glowPower=gleam;
    `
      )
    s.fragmentShader = 'varying float glowPower; uniform sampler2D swirls;\n' + s.fragmentShader
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `
        #include <roughnessmap_fragment>
        vec3 scaleMask=texture2D(swirls,vMapUv*1.9).rgb;
        float oxidation=smoothstep(.585,.81,dot(scaleMask,vec3(.6,.26,.14)));
        oxidation*=max(.0,1.-glowPower)*(1.-smoothstep(.42,.87,vColor.r));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.032,.161,.138),oxidation*.74);
        roughnessFactor=clamp(.362+.26*oxidation+.25*(scaleMask.y-.5)+.16*(scaleMask.z-.5),.22,.68);
    `
      )
      .replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=glowPower*vColor.rgb;
    `
      )
  }
  const rock = new T.MeshStandardMaterial({
    map: grain('stone'),
    bumpMap: grain('stone'),
    bumpScale: 0.036,
    roughness: 0.74,
    vertexColors: true,
    side: T.DoubleSide,
  })
  const wood = new T.MeshStandardMaterial({
    map: grain('oak'),
    bumpMap: grain('oak'),
    bumpScale: 0.011,
    roughness: 0.52,
    metalness: 0.13,
    vertexColors: true,
    side: T.DoubleSide,
  })
  wood.onBeforeCompile = (s) => {
    s.uniforms.woodAge = { value: noise }
    s.vertexShader =
      'varying vec3 board;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      board=position;
    `
      )
    s.fragmentShader = 'varying vec3 board; uniform sampler2D woodAge;\n' + s.fragmentShader
    s.fragmentShader = s.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      vec3 wear=texture2D(woodAge,board.xz*vec2(.094,.113)).rgb;
      float damp=smoothstep(.375,.62,wear.r*.83+.17*wear.g)*(1.-smoothstep(.15,.29,board.y));
      roughnessFactor=mix(.65,.246,damp);
      diffuseColor.rgb*=mix(1.,.57,damp);
    `
    )
  }
  const c = document.createElement('canvas')
  c.width = c.height = 96
  const ctx = c.getContext('2d')!,
    glow = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  glow.addColorStop(0, '#ffffff')
  glow.addColorStop(0.22, '#ffffff8c')
  glow.addColorStop(0.5, '#ffffff37')
  glow.addColorStop(1, '#ffffff00')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 96, 96)
  const soft = new T.CanvasTexture(c)
  function light(parent: T.Object3D, at: XYZ, w: number, color: number, amount = 0.35) {
    const mat = new T.SpriteMaterial({
      map: soft,
      color,
      transparent: true,
      opacity: amount,
      blending: T.AdditiveBlending,
      depthWrite: false,
    })
    const s = new T.Sprite(mat)
    s.scale.setScalar(w)
    s.position.set(...at)
    parent.add(s)
    return s
  }
  function spot(parent: T.Object3D, at: XYZ, w: number, d: number, color: number, amount = 0.6) {
    const p = piece(
      parent,
      new T.PlaneGeometry(w, d),
      new T.MeshBasicMaterial({
        map: soft,
        color,
        transparent: true,
        opacity: amount,
        depthWrite: false,
        blending: color === 0 ? T.NormalBlending : T.AdditiveBlending,
      })
    )
    p.rotation.x = -PI / 2
    p.position.set(...at)
    return p
  }
  return { noise, timer, metal, rock, wood, light, spot }
}
type Surfaces = ReturnType<typeof surfaces>

// 青铜螭首。嘴朝本地 +Z，出水口和口腔内壁共用造型尺寸。
function castDragon() {
  const a = new Cast()
  a.profile(
    [
      [-0.86, 1.63, 0.015, 0.014],
      [-0.81, 1.64, 0.26, 0.29],
      [-0.69, 1.65, 0.431, 0.44],
      [-0.46, 1.688, 0.58, 0.54],
      [-0.22, 1.746, 0.646, 0.557],
      [0.014, 1.78, 0.639, 0.539],
      [0.26, 1.82, 0.587, 0.472],
      [0.425, 1.841, 0.48, 0.363],
      [0.556, 1.83, 0.374, 0.275],
      [0.704, 1.806, 0.313, 0.198],
      [0.89, 1.78, 0.334, 0.171],
      [1.045, 1.804, 0.38, 0.204],
      [1.177, 1.811, 0.329, 0.185],
      [1.244, 1.793, 0.221, 0.127],
      [1.27, 1.782, 0.02, 0.01],
    ],
    0x896742,
    26
  )
  a.profile(
    [
      [-0.55, 1.41, 0.32, 0.29],
      [-0.16, 1.31, 0.592, 0.34],
      [0.26, 1.243, 0.528, 0.272],
      [0.58, 1.204, 0.364, 0.153],
      [0.77, 1.191, 0.313, 0.106],
      [0.94, 1.23, 0.339, 0.114],
      [1.072, 1.253, 0.225, 0.078],
      [1.132, 1.26, 0.031, 0.021],
    ],
    BRONZE
  )
  a.profile(
    [
      [0.18, 1.478, 0.452, 0.241],
      [0.64, 1.47, 0.305, 0.192],
      [0.86, 1.488, 0.253, 0.162],
      [0.943, 1.49, 0.13, 0.148],
      [0.971, 1.49, 0.02, 0.084],
    ],
    SHADOW,
    16
  )
  a.disk([0, 1.48, 0.937], 0.125, 0.106, 0.137, SHADOW, 16, [PI * 0.5, 0, 0])
  a.torus([0, 1.48, 0.988], 0.114, 0.019, COPPER, [0, 0, 0], 16)
  // 脖颈上逐层收窄的喉甲。
  a.disk([0, 1.088, -0.122], 0.57, 0.36, 0.681, AGED, 18)
  for (let i = 0; i < 3; i++) {
    const r = 0.665 - 0.049 * i,
      y = 0.979 + i * 0.102
    a.disk([0, y, -0.131], r - 0.028, 0.096, r, i === 1 ? RUST : COPPER, 18)
    a.torus([0, y + 0.034, -0.131], r - 0.015, 0.018, WEAR, undefined, 18)
  }
  for (const s of [-1, 1]) {
    const side = (path: Knot[], c: number, n = 6, k = (path.length - 1) * 3, e = 0) =>
      a.cord(
        path.map(([x, y, z, r]) => [s * x, y, z, r]),
        c,
        n,
        k,
        e
      )
    const tilt = (yaw: number, roll: number, pitch = 0): XYZ => [pitch, s * yaw, s * roll]
    // 颧骨的铸纹压在眼窝之下；眉尖向耳后分成两绺。
    a.bead([s * 0.477, 1.647, 0.316], 0.247, 0.262, 0.331, BRONZE, tilt(0.29, 0.16), 0, 1)
    a.bead([s * 0.421, 1.923, 0.51], 0.232, 0.167, 0.11, SHADOW, tilt(0.74, 0.241), 0, 1)
    a.bead([s * 0.416, 1.921, 0.554], 0.199, 0.113, 0.099, COPPER, tilt(0.74, 0.241), 0, 1)
    a.bead([s * 0.422, 1.916, 0.577], 0.153, 0.082, 0.105, JADE, tilt(0.68, 0.218), 0.96, 1)
    a.bead([s * 0.465, 1.917, 0.669], 0.02, 0.063, 0.033, SHADOW, tilt(0.69, 0.052))
    a.bead([s * 0.434, 1.956, 0.668], 0.017, 0.013, 0.015, IVORY, undefined, 2, -1)
    side(
      [
        [0.22, 1.966, 0.64, 0.043],
        [0.36, 2.034, 0.599, 0.086],
        [0.585, 2.127, 0.412, 0.099],
        [0.733, 2.15, 0.166, 0.078],
        [0.763, 2.285, -0.064, 0.008],
      ],
      AGED,
      8
    )
    side(
      [
        [0.232, 1.976, 0.691, 0.016],
        [0.387, 2.067, 0.641, 0.054],
        [0.604, 2.155, 0.45, 0.057],
        [0.786, 2.188, 0.201, 0.034],
        [0.822, 2.323, -0.018, 0.005],
      ],
      WEAR,
      7
    )
    side(
      [
        [0.495, 2.132, 0.402, 0.052],
        [0.645, 2.206, 0.272, 0.068],
        [0.692, 2.388, 0.15, 0.023],
        [0.638, 2.453, 0.086, 0.002],
      ],
      BRONZE
    )
    side(
      [
        [0.273, 1.844, 0.671, 0.011],
        [0.441, 1.811, 0.586, 0.034],
        [0.599, 1.881, 0.454, 0.039],
        [0.724, 2.046, 0.24, 0.006],
      ],
      BRIGHT
    )
    side(
      [
        [0.451, 1.748, 0.59, 0.032],
        [0.608, 1.716, 0.552, 0.038],
        [0.709, 1.8, 0.382, 0.037],
        [0.749, 1.921, 0.227, 0.005],
      ],
      RUST
    )
    // 视线外缘的云旋纹和侧鳍。
    for (let j = 0; j < 4; j++) {
      const y = 1.382 + j * 0.159,
        z = 0.116 - j * 0.031,
        l = j === 0 ? 0.84 : 1
      side(
        [
          [0.458, y, z, 0.125],
          [0.606 * l, y + 0.052, z - 0.14, 0.141],
          [0.694 * l, y + 0.108, z - 0.347, 0.104],
          [0.796 * l, y + 0.225 + j * 0.022, z - 0.553, 0.064],
          [0.77 * l, y + 0.42, z - 0.724, 0.004],
        ],
        j % 2 === 0 ? RUST : BRONZE,
        8,
        9
      )
      side(
        [
          [0.636 * l, y + 0.012, z - 0.03, 0.018],
          [0.741 * l, y + 0.093, z - 0.264, 0.03],
          [0.84 * l, y + 0.242, z - 0.552, 0.019],
          [0.78 * l, y + 0.388, z - 0.689, 0.004],
        ],
        WEAR,
        5,
        7
      )
    }
    side(
      [
        [0.424, 1.51, 0.625, 0.022],
        [0.579, 1.44, 0.543, 0.043],
        [0.697, 1.491, 0.418, 0.058],
        [0.746, 1.611, 0.34, 0.049],
        [0.699, 1.692, 0.47, 0.033],
        [0.649, 1.622, 0.513, 0.007],
      ],
      BRIGHT,
      7,
      16
    )
    // 鼻孔、吻缘与阴刻的嘴线。
    a.bead([s * 0.23, 1.846, 1.111], 0.209, 0.144, 0.163, COPPER, tilt(0.28, 0.185), 0, 1)
    a.bead([s * 0.233, 1.874, 1.185], 0.122, 0.069, 0.097, SHADOW, tilt(0.52, 0.36, -0.28))
    a.torus([s * 0.231, 1.881, 1.217], 0.108, 0.019, BRIGHT, tilt(0.52, 0.36, -0.42), 16, 0, [1, 0.63, 1])
    side(
      [
        [0.06, 1.849, 1.252, 0.019],
        [0.141, 1.983, 1.144, 0.039],
        [0.235, 2.002, 1.052, 0.04],
        [0.308, 1.945, 0.91, 0.027],
        [0.206, 1.966, 0.756, 0.012],
      ],
      BRIGHT
    )
    side(
      [
        [0.014, 1.659, 1.246, 0.025],
        [0.275, 1.656, 1.175, 0.054],
        [0.386, 1.644, 1.016, 0.064],
        [0.345, 1.641, 0.763, 0.051],
        [0.398, 1.69, 0.609, 0.052],
        [0.533, 1.661, 0.493, 0.006],
      ],
      COPPER,
      7
    )
    side(
      [
        [0.018, 1.648, 1.258, 0.012],
        [0.283, 1.627, 1.19, 0.022],
        [0.407, 1.615, 1.018, 0.021],
        [0.367, 1.625, 0.767, 0.016],
        [0.403, 1.675, 0.607, 0.006],
      ],
      BRIGHT,
      5
    )
    side(
      [
        [0.008, 1.219, 1.125, 0.018],
        [0.228, 1.22, 1.035, 0.031],
        [0.347, 1.232, 0.849, 0.042],
        [0.373, 1.285, 0.647, 0.037],
        [0.479, 1.398, 0.463, 0.014],
      ],
      WEAR
    )
    side(
      [
        [0.298, 1.656, 0.972, 0.08],
        [0.292, 1.506, 1.005, 0.047],
        [0.258, 1.369, 1.095, 0.006],
      ],
      IVORY,
      8,
      6
    )
    for (let j = 0; j < 3; j++) {
      const x = 0.297 + j * 0.032,
        z = 0.858 - 0.114 * j
      a.disk([s * x, 1.535, z], 0.059, 0.18, 0.009, IVORY, 7, tilt(0, 0.145, -0.066))
      a.disk([s * x, 1.356, z - 0.042], 0.003, 0.135, 0.043, IVORY, 6, tilt(0, -0.126, 0.261))
    }
    // 双须弯回颊边，末梢嵌金。
    side(
      [
        [0.352, 1.788, 1.103, 0.053],
        [0.498, 1.782, 1.089, 0.042],
        [0.703, 1.708, 0.986, 0.037],
        [0.899, 1.684, 0.78, 0.029],
        [1.024, 1.717, 0.525, 0.022],
        [1.029, 1.846, 0.431, 0.016],
        [0.962, 1.897, 0.5, 0.003],
      ],
      BRIGHT,
      6,
      21
    )
    side(
      [
        [0.366, 1.741, 1.135, 0.039],
        [0.57, 1.649, 1.121, 0.025],
        [0.749, 1.482, 0.993, 0.022],
        [0.916, 1.42, 0.728, 0.013],
        [1.005, 1.508, 0.525, 0.003],
      ],
      WEAR,
      6,
      14
    )
    // 身后也能辨识双分枝的角。角根套着两只金箍。
    side(
      [
        [0.352, 2.056, -0.075, 0.186],
        [0.422, 2.274, -0.17, 0.151],
        [0.56, 2.453, -0.369, 0.108],
        [0.691, 2.606, -0.56, 0.075],
        [0.73, 2.818, -0.666, 0.04],
        [0.691, 2.941, -0.639, 0.003],
      ],
      COPPER,
      9,
      15
    )
    side(
      [
        [0.527, 2.413, -0.328, 0.104],
        [0.678, 2.499, -0.29, 0.072],
        [0.78, 2.654, -0.233, 0.045],
        [0.869, 2.717, -0.258, 0.004],
      ],
      BRIGHT,
      7,
      9
    )
    side(
      [
        [0.375, 2.222, -0.047, 0.025],
        [0.469, 2.389, -0.177, 0.032],
        [0.612, 2.551, -0.39, 0.024],
        [0.704, 2.704, -0.542, 0.021],
        [0.691, 2.944, -0.639, 0.002],
      ],
      GOLD,
      5,
      10
    )
    for (let i = 0; i < 2; i++) {
      a.torus(
        [s * (0.422 + i * 0.044), 2.26 + 0.086 * i, -0.169 - 0.069 * i],
        0.149 - i * 0.017,
        0.026,
        BRIGHT,
        tilt(0.094, -0.383, -2.23),
        14
      )
    }
    side(
      [
        [0.439, 1.982, -0.146, 0.197],
        [0.606, 2.069, -0.379, 0.154],
        [0.642, 2.169, -0.69, 0.092],
        [0.622, 2.271, -0.87, 0.009],
      ],
      AGED,
      8,
      8
    )
    side(
      [
        [0.601, 1.95, -0.22, 0.034],
        [0.727, 2.004, -0.422, 0.032],
        [0.714, 2.116, -0.606, 0.022],
        [0.626, 2.26, -0.852, 0.005],
      ],
      WEAR
    )
    // 后脑铠片的贴金回纹。玩家从南面看见北向龙首时仍有完整的主图案。
    for (let j = 0; j < 3; j++) {
      const y = 1.362 + j * 0.211
      side(
        [
          [0.006, y, -0.912, 0.04],
          [0.256, y + 0.073, -0.836, 0.072],
          [0.471, y + 0.224, -0.688, 0.068],
          [0.524, y + 0.382, -0.565, 0.008],
        ],
        j === 0 ? COPPER : AGED,
        7,
        7
      )
      side(
        [
          [0.006, y + 0.017, -0.954, 0.016],
          [0.268, y + 0.12, -0.872, 0.027],
          [0.496, y + 0.254, -0.701, 0.028],
          [0.545, y + 0.341, -0.571, 0.008],
        ],
        BRIGHT,
        5,
        7
      )
    }
    side(
      [
        [0.18, 2.019, 0.64, 0.018],
        [0.252, 2.179, 0.24, 0.074],
        [0.218, 2.273, -0.094, 0.124],
        [0.24, 2.374, -0.468, 0.084],
        [0.312, 2.403, -0.735, 0.004],
      ],
      RUST,
      7,
      10
    )
    side(
      [
        [0.126, 2.052, 0.629, 0.016],
        [0.183, 2.276, 0.255, 0.041],
        [0.156, 2.365, -0.165, 0.044],
        [0.229, 2.435, -0.512, 0.026],
        [0.301, 2.418, -0.719, 0.004],
      ],
      BRIGHT,
      5,
      10
    )
  }
  a.cord(
    [
      [0, 1.98, 0.955, 0.021],
      [0, 2.099, 0.581, 0.064],
      [0, 2.258, 0.35, 0.108],
      [0, 2.374, -0.017, 0.136],
      [0, 2.48, -0.437, 0.121],
      [0, 2.609, -0.704, 0.051],
      [0, 2.791, -0.842, 0.006],
    ],
    COPPER,
    8,
    17
  )
  a.cord(
    [
      [0, 2.412, 0.208, 0.026],
      [0, 2.508, -0.106, 0.047],
      [0, 2.576, -0.422, 0.04],
      [0, 2.661, -0.662, 0.023],
      [0, 2.791, -0.839, 0.001],
    ],
    GOLD,
    6,
    12
  )
  a.box([0, 2.173, 0.511], 0.211, 0.211, 0.081, WEAR, [-0.68, 0, PI / 4])
  a.box([0, 2.207, 0.547], 0.134, 0.134, 0.068, JADE, [-0.68, 0, PI / 4], 0.87)
  a.bead([0, 2.028, -0.793], 0.217, 0.25, 0.092, COPPER, [0.45, 0, 0])
  a.torus([0, 2.023, -0.874], 0.165, 0.02, BRIGHT, [0.44, 0, 0], 16)
  a.bead([0, 2.023, -0.875], 0.099, 0.147, 0.062, JADE, [0.45, 0, 0], 1.14)
  return a.finish()
}

function roundBase() {
  const stone = new Cast(),
    a = new Cast()
  const polygon = (y: number, rTop: number, rBase: number, h: number, color: number) =>
    stone.disk([0, y, 0], rTop, h, rBase, color, 12, [0, PI / 12, 0])
  polygon(0.092, 1.148, 1.205, 0.176, 0x62665f)
  polygon(0.212, 1.02, 1.146, 0.077, 0x978c75)
  polygon(0.369, 0.973, 0.99, 0.257, 0x4b5b60)
  polygon(0.557, 1.035, 0.95, 0.135, 0x807865)
  polygon(0.632, 0.998, 1.035, 0.057, 0x9f9582)
  // 十二面基座，每面一枚螺纹水印和两枚铜钉。
  for (let j = 0; j < 12; j++) {
    const t = (j * TAU) / 12,
      x = sin(t),
      z = cos(t)
    a.box([x * 0.948, 0.379, z * 0.948], 0.424, 0.199, 0.064, AGED, [0, t, 0])
    a.box([x * 0.982, 0.379, z * 0.982], 0.12, 0.12, 0.018, WEAR, [0, t, PI / 4])
    a.box([x * 0.994, 0.379, z * 0.994], 0.068, 0.068, 0.021, RUST, [0, t, PI / 4])
    for (const s of [-1, 1]) {
      const p = (j * TAU) / 12 + s * 0.153
      a.bead([sin(p) * 0.99, 0.381, cos(p) * 0.99], 0.026, 0.032, 0.026, BRIGHT, undefined, 0, -1)
    }
  }
  a.disk([0, 0.704, 0], 0.817, 0.123, 0.929, AGED, 32)
  a.disk([0, 0.784, 0], 0.872, 0.064, 0.817, COPPER, 32)
  a.disk([0, 0.876, 0], 0.915, 0.126, 0.869, BRONZE, 32)
  a.disk([0, 0.962, 0], 0.795, 0.048, 0.909, DARK, 32)
  for (const [r, y, s, c] of [
    [1.028, 0.556, 0.028, BRONZE],
    [0.912, 0.66, 0.026, WEAR],
    [0.869, 0.804, 0.025, WEAR],
    [0.919, 0.94, 0.026, BRIGHT],
    [0.785, 0.985, 0.017, WEAR],
  ]) {
    a.torus([0, y, 0], r, s, c, undefined, 32)
  }
  for (let j = 0; j < 32; j++) {
    const p = (j * TAU) / 32,
      bar = j % 4 === 0
    a.box(
      [0.89 * sin(p), 0.876, 0.89 * cos(p)],
      bar ? 0.107 : 0.065,
      bar ? 0.112 : 0.07,
      0.078,
      bar ? BRIGHT : COPPER,
      [0, p, 0]
    )
  }
  for (let j = 0; j < 16; j++) {
    const t = (j * TAU) / 16
    const offset = (u: number, y: number, R: number): XYZ => [R * sin(t + u), y, R * cos(t + u)]
    const left = offset(-0.161, 1.01, 0.58),
      right = offset(0.161, 1.01, 0.58)
    const tip = offset(0, 1.094, 0.805),
      mid = offset(0, 0.984, 0.825),
      base = offset(0, 0.964, 0.554)
    a.panel([tip, left, mid], j % 2 === 0 ? RUST : COPPER, 0.12)
    a.panel([tip, mid, right], j % 2 === 0 ? AGED : BRONZE, 0.08)
    a.panel([left, base, mid], COPPER)
    a.panel([mid, base, right], WEAR)
  }
  // 与水槽齐平的环状集水盂，错向时喷出的水落在此处。
  for (const [r, h, c] of [
    [1.25, 0.025, DARK],
    [1.291, 0.023, WEAR],
    [1.827, 0.031, BRONZE],
    [1.88, 0.02, WEAR],
  ]) {
    a.torus([0, 0.044, 0], r, h, c, undefined, 52)
  }
  a.disk([0, 0.007, 0], 1.806, 0.014, 1.807, AGED, 52)
  for (let j = 0; j < 48; j++) {
    const t = (j * TAU) / 48
    a.box(
      [1.546 * sin(t), 0.024, 1.546 * cos(t)],
      j % 3 === 0 ? 0.096 : 0.044,
      0.02,
      j % 3 === 0 ? 0.47 : 0.24,
      j % 3 === 0 ? BRONZE : SHADOW,
      [0, t, 0]
    )
  }
  return { metal: a.finish(), stone: stone.finish() }
}

function crank() {
  const a = new Cast()
  for (const s of [-1, 1]) {
    a.rod([s * 0.72, 0.11, 0], [s * 1.104, 0.264, 0], 0.055, COPPER, 0.076, 9)
    a.box([s * 1.11, 0.241, 0], 0.189, 0.127, 0.379, BRONZE, [0, 0, s * 0.093])
    a.disk([s * 1.11, 0.381, 0], 0.041, 0.26, 0.063, WEAR, 9)
    a.disk([s * 1.11, 0.537, 0], 0.064, 0.09, 0.047, BRIGHT, 10)
    a.disk([s * 1.11, 0.724, 0], 0.059, 0.31, 0.059, RED, 10)
    for (let j = 0; j < 5; j++) a.torus([s * 1.11, 0.604 + 0.053 * j, 0], 0.056, 0.011, 0xe27536, [0.14, 0, 0], 10)
    a.bead([s * 1.11, 0.919, 0], 0.089, 0.093, 0.089, BRIGHT)
    a.torus([s * 1.11, 0.926, 0], 0.161, 0.025, WEAR, [0, PI / 2, 0], 20)
    a.bead([s * 1.11, 0.924, s * 0.064], 0.036, 0.034, 0.031, JADE, undefined, 1.2, -1)
  }
  return a.finish()
}

// 水面、喷流、贴地飞沫共用平铺的细波纹，所有时间取自游戏时钟。
const waterOutput = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`
function jetGeometry() {
  const xyz: number[] = [],
    uv: number[] = [],
    index: number[] = [],
    filament: number[] = []
  for (let j = 0; j <= 5; j++) {
    const start = xyz.length / 3,
      N = j === 0 ? 16 : 5,
      M = j === 0 ? 22 : 14
    for (let m = 0; m <= M; m++)
      for (let i = 0; i <= N; i++) {
        const k = start + (N + 1) * m + i
        xyz.push(0, 0, 0)
        uv.push(i / N, m / M)
        filament.push(j)
        if (i < N && m < M) index.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1)
      }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('filament', new T.Float32BufferAttribute(filament, 1))
  g.setIndex(index)
  g.boundingSphere = new T.Sphere(new V(0, 0.77, 1.62), 1.42)
  return g
}
function jet(parent: T.Object3D, m: Surfaces, geometry: T.BufferGeometry) {
  const strength = { value: 0 },
    pressure = { value: 0 }
  const body = piece(
    parent,
    geometry,
    new T.ShaderMaterial({
      uniforms: { timer: m.timer, noiseMap: { value: m.noise }, pressure, strength },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: `
      attribute float filament;
      varying vec3 rel;
      varying vec3 n;
      varying vec3 eye;
      uniform float timer,pressure,strength;
      void main(){
        float side=step(.5,filament);
        float u=uv.y,t=timer*1.64;
        float b=uv.x*6.2831853;
        float angle=filament*1.268+sin(u*7.-t*3.+filament)*.24;
        float off=(.018+.146*u*u+.046*sin(t*6.+filament)*u)*side*strength;
        float startSlope=.077+pressure*.122;
        float run=.645+pressure*.69;
        float drop=1.433+startSlope;
        float ripple=sin(b*3.+u*8.-t*5.)*.13+sin(u*31.-t*18.+filament)*.109+u*.083*cos(u*46.+t*12.);
        float rad=mix(.099-.045*u+.026*u*u*u,.014-.006*u,side)*strength*(1.+ripple);
        vec2 flow=normalize(vec2(run,2.*drop*u-startSlope));
        vec3 p=vec3(u*.013*sin(u*29.-t*12.),1.49+startSlope*u-drop*u*u,.951+run*u);
        p+=vec3(cos(angle),flow*sin(angle))*off;
        vec3 rim=vec3(cos(b),flow*sin(b));
        p+=rim*rad;
        vec4 scenePoint=modelMatrix*vec4(p,1.);
        n=normalize(mat3(modelMatrix)*rim);eye=cameraPosition-scenePoint.xyz;
        rel=vec3(uv,filament);gl_Position=projectionMatrix*viewMatrix*scenePoint;
      }
    `,
      fragmentShader: `
      varying vec3 rel,n,eye;
      uniform sampler2D noiseMap;
      uniform float timer,pressure,strength;
      void main(){
        vec2 uv=vec2(rel.x,(rel.y-timer*1.17)*1.304);
        vec3 f=texture2D(noiseMap,uv*vec2(1.,.88)+vec2(timer*.039,rel.z*.097)).rgb;
        vec3 micro=texture2D(noiseMap,uv*vec2(2.,1.33)+f.xy*.039).rgb;
        float side=step(.5,rel.z);
        if(side>.5&&f.x<.44+rel.y*.142-micro.g*.112)discard;
        vec3 perturbed=normalize(n+(micro-.5)*1.15);
        float edge=pow(1.-abs(dot(perturbed,normalize(eye))),1.61);
        float spec=pow(max(0.,dot(reflect(-normalize(eye),perturbed),normalize(vec3(-.64,.66,.42)))),8.);
        float gleam=smoothstep(.535,.9,mix(f.y,micro.x,.39));
        vec3 body=mix(vec3(.01,.078,.084),vec3(.109,.362,.374),f.r*.69+pressure*.28);
        body+=vec3(.58,.95,1.)*(.61*edge+.79*gleam+.39*side)+vec3(1.63,1.78,1.34)*spec;
        float alpha=clamp(.42+.33*edge+gleam*.35,.32,1.)*smoothstep(0.,.25,strength);
        gl_FragColor=vec4(body,alpha);
        ${waterOutput}
      }
    `,
    })
  )
  body.name = '螭吻 • 主水与流丝'
  body.renderOrder = 4
  return (value: number, force: number) => {
    body.visible = value > 0.026
    strength.value = value
    pressure.value = force
  }
}

function spray(parent: T.Object3D, m: Surfaces, count: number, extent = 0) {
  const random01 = random(227 + count),
    params: number[] = [],
    p: number[] = []
  for (let i = 0; i < count; i++) {
    p.push(0, 0, 0)
    params.push(random01(), random01(), random01(), random01())
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geometry.setAttribute('trajectory', new T.Float32BufferAttribute(params, 4))
  geometry.boundingSphere = new T.Sphere(new V(), extent * 0.5 + 1.82)
  const strength = { value: 1 }
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { timer: m.timer, strength, extent: { value: extent } },
    vertexShader: `
      uniform float timer,strength,extent;
      attribute vec4 trajectory;varying vec2 fade;
      void main(){
        vec4 v=trajectory;
        float t=fract(timer*(1.59+v.y*1.36)+v.x);
        float r=(.055+t*(.12+v.z*.482))*(strength*.69+.31);
        float a=v.w*6.28318;
        vec3 p=vec3(r*cos(a),4.*t*(1.-t)*(.025+strength*(.073+v.y*v.y*.42)),r*sin(a));
        p.z+=(v.x-.5)*extent;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((6.+v.z*24.)*strength/max(.01,-mv.z),1.,8.);
        fade=vec2(strength*(1.-t*.81),v.y);
      }
    `,
    fragmentShader: `
      varying vec2 fade;
      void main(){
        float a=1.-smoothstep(.06,.51,length(gl_PointCoord-.5));
        gl_FragColor=vec4(mix(vec3(.32,.69,.82),vec3(1.11,1.62,1.47),fade.y),a*fade.x);
        ${waterOutput}
      }
    `,
  })
  const points = new T.Points(geometry, mat)
  points.name = '细滴'
  points.renderOrder = 6
  parent.add(points)
  return {
    points,
    set: (amount: number) => {
      points.visible = amount > 0.05
      strength.value = amount
    },
  }
}

function eddy(parent: T.Object3D, m: Surfaces, radius: number, stretch = 1) {
  const strength = { value: 1 }
  const swirl = piece(
    parent,
    new T.PlaneGeometry(2 * radius, 2 * radius * stretch),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { timer: m.timer, strength, noiseMap: { value: m.noise } },
      vertexShader: `
      varying vec2 point;
      void main(){point=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
      fragmentShader: `
      varying vec2 point;
      uniform sampler2D noiseMap;
      uniform float timer,strength;
      void main(){
        vec3 f=texture2D(noiseMap,point*.74+vec2(timer*.072,.41)).rgb;
        float d=length(point)+.16*(f.x-.5)+.048*(f.z-.5);
        float fall=1.-smoothstep(.09,.935,d);
        float ring=pow(max(0.,cos(d*33.-timer*8.7+f.r*1.74)),6.);
        float froth=pow(max(0.,f.g*1.53-.19),2.)*fall;
        gl_FragColor=vec4(vec3(.034,.29,.27)+vec3(.65,.84,.92)*(froth+.68*ring),fall*strength);
        ${waterOutput}
      }
    `,
    })
  )
  swirl.name = '落水涟漪'
  swirl.rotation.x = -PI / 2
  swirl.renderOrder = 2
  return {
    swirl,
    set: (amount: number) => {
      swirl.visible = amount > 0.03
      strength.value = amount
    },
  }
}
function channelWater(parent: T.Object3D, m: Surfaces, width: number, length: number, falling = false) {
  const head = { value: 0 }
  const geometry = new T.PlaneGeometry(width, length, falling ? 27 : 1, falling ? 17 : 1)
  const stream = piece(
    parent,
    geometry,
    new T.ShaderMaterial({
      uniforms: {
        timer: m.timer,
        head,
        lengthM: { value: length },
        noiseMap: { value: m.noise },
        chute: { value: falling ? 1 : 0 },
      },
      side: T.DoubleSide,
      transparent: falling,
      depthWrite: !falling,
      forceSinglePass: true,
      vertexShader: `
      varying vec2 cell;varying vec3 view;
      uniform float chute,timer;
      void main(){
        cell=vec2(uv.x,1.-uv.y);
        vec3 point=position;
        if(chute>.5){
          // 水帘离开吐口时近乎水平，随后加速下落；越往下水束越散。
          float t=cell.y;
          float ripples=sin(uv.x*21.+t*9.-timer*8.8)+.5*cos(61.*uv.x+timer*9.6-t*12.);
          point.x*=.94+t*t*(.21+.108*ripples);
          point.y=-1.228*t*t-.052*t+.013*ripples;
          point.z=.677*t+.044*t*ripples+.058*t*sin(41.*uv.x);
        }
        vec4 p=modelMatrix*vec4(point,1.);
        view=cameraPosition-p.xyz;gl_Position=projectionMatrix*viewMatrix*p;
      }
    `,
      fragmentShader: `
      varying vec2 cell;varying vec3 view;
      uniform sampler2D noiseMap;
      uniform float timer,head,lengthM,chute;
      void main(){
        float v=cell.y*lengthM;
        vec2 a=vec2(cell.x*.486,v*.224-timer*.64);
        vec3 f=texture2D(noiseMap,a).rgb;
        vec3 g=texture2D(noiseMap,a*vec2(2.8,1.84)+vec2(f.x*.048,-timer*.16)).rgb;
        float end=(head-cell.y)*lengthM+(g.r-.5)*.136+(f.r-.5)*.21;
        if(end<0.)discard;
        float edge=smoothstep(.32,.49,abs(cell.x-.5));
        float froth=(1.-smoothstep(.0,.35,end))+.28*edge+.28*chute;
        float wave=smoothstep(.542,.853,f.y*.61+g.x*.39);
        float wake=smoothstep(.61,.96,f.r*.72+g.g*.28)*pow(max(0.,1.-abs(normalize(view).y)),1.72);
        vec3 color=mix(vec3(.006,.066,.078),vec3(.043,.324,.275),f.x);
        color+=vec3(.62,.91,.94)*(froth*(.4+g.b*.9)+.61*wave+1.72*wake);
        color+=vec3(.048,.144,.136)*max(0.,cos(5.7*v-timer*11.44+f.g));
        float opacity=1.;
        if(chute>.5){
          float layer=cos(cell.x*58.+5.*g.x+cell.y*.9);
          float mist=.41*layer+.46*g.x+.44*f.y;
          opacity=.31+.63*smoothstep(.17,.80,mist);
          opacity*=1.-smoothstep(.35+(1.-cell.y)*.14,.512,abs(cell.x-.5)+.092*(g.r-.5));
          color+=vec3(.92,.92,.85)*smoothstep(.7,.9,mist)*cell.y;
        }
        gl_FragColor=vec4(color,opacity);
        ${waterOutput}
      }
    `,
    })
  )
  if (falling) {
    geometry.boundingSphere = new T.Sphere(new V(0, -0.585, 0.34), 1.1)
    stream.renderOrder = 3
  }
  return {
    stream,
    set: (amount: number) => {
      stream.visible = amount > 0.004
      head.value = amount > 0.999 ? 2 : amount
    },
  }
}

// 提示用金纸银杏叶。分叉的扇缘与叶脉由实面构成，斜看也能看清折痕。
function leaves(parent: T.Object3D, m: Surfaces, start: number, length: number) {
  const leaf = new Cast()
  const vein = (t: number, scale: number): XYZ => {
    const a = t * 1.22,
      r = scale * (0.28 - 0.075 * max(0, 1 - abs(t) * 4) + 0.013 * sin(22 * t))
    return [r * sin(a), 0.041 * abs(t) * scale + 0.017 * sin(13 * t), r * cos(a) - 0.09]
  }
  for (let j = 0; j < 16; j++) {
    const t = j / 8 - 1,
      u = t + 0.125
    leaf.panel([[0, 0, -0.082], vein(t, 1), vein(u, 1)], j % 3 === 0 ? GOLD : 0xffb637, j % 2 ? 1.18 : 1.82)
  }
  leaf.rod([0, 0, -0.251], [0, 0.011, -0.039], 0.011, BRIGHT, 0.008, 4)
  const count = length > 10 ? 12 : 6
  const geo = leaf.finish()
  const all = new T.InstancedMesh(geo, m.metal, count)
  all.name = '逐流金叶'
  all.frustumCulled = false
  parent.add(all)
  const transform = new T.Object3D()
  return (time: number, active: boolean) => {
    all.visible = active
    if (!active) return
    for (let i = 0; i < count; i++) {
      const t = (time * 2.64) / length + i / count,
        u = t - floor(t),
        angle = t * TAU
      const open = smooth(u * 11) * smooth((1 - u) * 11)
      transform.position.set(
        sin(i * 2.53 + angle) * 0.104,
        0.138 + (1 + cos(time * 3.38 + i)) * 0.076,
        start + u * length
      )
      transform.rotation.set(
        -0.32 + 0.16 * sin(i + 0.87 * time),
        0.29 * cos(angle + i),
        sin(time * 3.3 + i * 4.18) * 0.55,
        'YXZ'
      )
      transform.scale.setScalar(max(0.001, open * (0.68 + (i % 3) * 0.192)))
      transform.updateMatrix()
      all.setMatrixAt(i, transform.matrix)
    }
    all.instanceMatrix.needsUpdate = true
  }
}

function conduit(parent: T.Object3D, m: Surfaces, north: boolean) {
  const root = group(parent, north ? '北渠 • 入池' : '东渠 • 引水')
  root.position.copy(north ? sites.head2 : sites.head1)
  root.rotation.y = north ? PI : PI / 2
  const start = 1.754,
    end = north ? 8.96 : 20.28,
    length = end - start
  const copper = new Cast()
  copper.box([0, 0.027, (start + end) / 2], 0.664, 0.043, length, SHADOW)
  const bays = round(length / 1.48)
  for (const s of [-1, 1]) {
    const x = s * 0.314
    copper.box([x, 0.06, (start + end) * 0.5], 0.142, 0.099, length, BRONZE)
    copper.box([x + s * 0.033, 0.108, (start + end) * 0.5], 0.023, 0.014, length, BRIGHT)
    copper.box([x - s * 0.06, 0.107, (start + end) * 0.5], 0.013, 0.019, length, WEAR)
    for (let i = 0; i < bays; i++) {
      const z = start + (length * (i + 0.5)) / bays
      copper.box([x, 0.11, z], 0.16, 0.013, 0.369, AGED)
      copper.box([x, 0.126, z], 0.067, 0.015, 0.067, BRIGHT, [0, PI * 0.25, 0])
      for (const sign of [-1, 1]) copper.box([x, 0.124, z + sign * 0.146], 0.128, 0.017, 0.024, COPPER)
      // 三角錾口沿水流方向依次排开。
      for (let k = 0; k < 2; k++) {
        const a = z - 0.446 - k * 0.132
        copper.panel(
          [
            [0.242 * s, 0.059, a - 0.114],
            [0, 0.059, a + 0.04],
            [0, 0.059, a + 0.105],
            [0.242 * s, 0.059, a - 0.044],
          ],
          COPPER,
          0.074
        )
      }
    }
  }
  if (north) {
    // 铜槽经栏板下的暗涵入池，两端用相同的折边铜箍说明水路。
    copper.box([0, 0.148, 8.786], 0.873, 0.206, 0.091, AGED)
    copper.box([0, 0.108, 8.732], 0.562, 0.127, 0.034, SHADOW)
    copper.box([0, 0.251, 8.781], 0.932, 0.026, 0.181, COPPER)
    copper.box([0, 0.228, 8.728], 0.615, 0.015, 0.073, WEAR)
    for (const s of [-1, 1]) {
      copper.box([0.359 * s, 0.176, 8.701], 0.092, 0.083, 0.087, COPPER, [0, 0, PI / 4])
      copper.bead([0.359 * s, 0.176, 8.654], 0.026, 0.026, 0.009, BRIGHT, undefined, 0, -1)
    }
    for (let j = -4; j <= 4; j++)
      copper.rod([j * 0.061, 0.055, 8.711], [j * 0.061, 0.193, 8.711], 0.01, BRONZE, 0.013, 5)
    copper.box([0, -0.166, 9.076], 0.891, 0.234, 0.34, AGED)
    copper.box([0, -0.073, 9.262], 0.916, 0.048, 0.122, COPPER)
    copper.box([0, -0.265, 9.272], 0.874, 0.043, 0.087, WEAR)
    copper.box([0, -0.184, 9.257], 0.67, 0.158, 0.056, SHADOW)
    for (const s of [-1, 1]) copper.box([s * 0.382, -0.176, 9.267], 0.044, 0.273, 0.073, BRIGHT)
  }
  piece(root, copper.finish(), m.metal, true)
  const active = channelWater(root, m, 0.512, length)
  active.stream.name = '铜槽活水'
  active.stream.rotation.x = -PI / 2
  active.stream.position.set(0, 0.0815, start + length / 2)
  const front = spray(root, m, 76)
  const guide = leaves(root, m, start, length)
  const curtain = north ? channelWater(root, m, 0.565, 1.198, true) : null
  if (curtain) curtain.stream.position.set(0, -0.143, 9.271)
  const plume = north ? spray(root, m, 105) : undefined,
    foot = north ? eddy(root, m, 1.16) : undefined
  if (plume) plume.points.position.set(0, -1.267, 9.912)
  if (foot) foot.swirl.position.set(0, -1.287, 9.91)
  return (g: Journey, t: number, solved: boolean) => {
    const u = solved ? clamp((t - 0.31) / (north ? 0.786 : 1.891)) : 0
    active.set(u)
    front.points.position.set(0, 0.091, start + length * u)
    front.set(u === 1 ? 0 : smooth(u * 8) * 0.81)
    guide(g.time, !!g.idleWater && (north ? !!g.f.head1 : !g.f.head1))
    if (curtain && plume && foot) {
      const fall = u === 1 ? clamp((t - 1.086) / 0.221) : 0
      curtain.set(fall)
      plume.set(fall * 0.824)
      foot.set(fall * 0.93)
    }
  }
}

function sediment() {
  const randomBetween = random(897)
  const dirt = new Cast()
  for (let j = 0; j < 66; j++) {
    const a = (j * TAU) / 66,
      x = sin(a),
      z = cos(a)
    const r = randomBetween(1.04, 1.235)
    const w = randomBetween(0.114, 0.235),
      c = j % 4 === 0 ? 0x7d7243 : j % 5 === 0 ? 0x423624 : 0x57462c
    dirt.bead(
      [r * x, randomBetween(0.042, 0.115), r * z],
      w,
      w * randomBetween(0.36, 0.933),
      w * 1.51,
      c,
      [randomBetween(-0.4, 0.4), a, randomBetween(-0.4, 0.4)],
      0,
      -1
    )
    if (j % 3 === 0)
      for (let k = 0; k < 4; k++) {
        dirt.bead(
          [r * x * 1.24, 0.068, r * z * 1.24],
          randomBetween(0.063, 0.114),
          randomBetween(0.046, 0.117),
          0.083,
          0x655034,
          undefined,
          0,
          -1
        )
        const p: XYZ = [r * x, 0.083, r * z]
        const q: XYZ = [
          p[0] + x * 0.12 + randomBetween(-0.13, 0.13),
          randomBetween(0.197, 0.53),
          p[2] + z * 0.24 + randomBetween(-0.16, 0.16),
        ]
        dirt.panel([p, [p[0] + 0.041, p[1], p[2] + 0.014], q], k % 2 ? REED : 0x62713b)
      }
  }
  return dirt.finish()
}

function fountains(parent: T.Object3D, m: Surfaces) {
  const head = castDragon(),
    base = roundBase(),
    handles = crank(),
    flow = jetGeometry()
  const root = group(parent, '沉钟水院 • 螭首引水')
  const eastConduit = conduit(root, m, false),
    northConduit = conduit(root, m, true)
  const heads = [sites.head1, sites.head2].map((anchor, index) => {
    const pedestal = group(root, index ? '东首' : '西首')
    pedestal.position.copy(anchor)
    const rotor = group(pedestal, '旋盘')
    piece(pedestal, base.metal, m.metal, true)
    piece(pedestal, base.stone, m.rock, true)
    m.spot(pedestal, [0, 0.012, 0], 5.88, 5.88, 0, 0.81)
    piece(rotor, head, m.metal, true)
    const crank = piece(rotor, handles, m.metal, true)
    const glow = m.light(rotor, [0, 2.22, 0.607], 0.61, 0x44ffda, 0.23)
    const eyeLights = [-1, 1].map((s) => m.light(rotor, [s * 0.49, 1.934, 0.704], 0.548, 0x4bf9d8, 0.19))
    const jetStream = jet(rotor, m, flow),
      sprayDrops = spray(rotor, m, 92)
    const foam = eddy(rotor, m, 0.655)
    const old = index === 1 ? piece(pedestal, sediment(), m.rock, true) : undefined
    let yaw = 0
    return (g: Journey, dt: number, fresh: boolean, age: number, unlocked: number) => {
      const target = ((g.rotating[index] - 1) * PI) / 2
      if (fresh || abs(dt) > 0.32) yaw = target
      else {
        const gap = Math.atan2(sin(target - yaw), cos(target - yaw))
        yaw += gap * (1 - Math.exp(-max(0, dt) * 11.9))
      }
      rotor.rotation.y = yaw
      crank.position.y = -1.02 + unlocked * 1.73
      crank.visible = unlocked > 0.042
      const solved = !!(index ? g.f.bridge : g.f.head1)
      const turning = abs(sin((target - yaw) / 2))
      const tap = smooth((age - 0.082) / 0.32)
      const flowPower = solved ? tap : 0
      const surge = age < 2.56 ? sin(PI * clamp((age - 0.14) / 2.38)) : 0
      const pressure = solved ? 1 : 0.282 + 0.33 * surge
      const amount = unlocked * pressure * (1 - min(1, turning * 1.51))
      const wet = 1.596 + flowPower * 0.69
      jetStream(amount, flowPower)
      sprayDrops.points.position.set(0, 0.083, wet)
      sprayDrops.set(amount * 0.81)
      foam.swirl.position.set(0, solved ? 0.092 : 0.063, wet)
      foam.set(0.84 * amount + 0.099 * unlocked)
      if (old) {
        old.visible = unlocked < 0.995
        old.position.y = -0.407 * unlocked
        old.scale.set(1 + unlocked * 0.357, 1 - unlocked * 0.825, 1 + unlocked * 0.357)
      }
      const flash = unlocked * (0.156 + sin(g.time * 4.53) * 0.038 + 0.123 * surge)
      glow.material.opacity = flash * 1.37
      for (const e of eyeLights) e.material.opacity = flash
    }
  })
  let last: Journey | undefined
  return (g: Journey, dt: number) => {
    const gap = abs(g.d - 161)
    root.visible = gap < 43
    if (!root.visible) {
      last = undefined
      return
    }
    const t = g.streamAge
    // 旋转东首不会让已接通的东渠重新从零开始灌水。
    const second = g.rotating[1] !== 0 || g.f.bridge || g.f.rotA1 === false
    const ageWest = second ? 100 : t,
      ageEast = second ? t : 100
    const exposed = g.f.head1 ? smooth((ageWest - 1.979) / 0.434) : 0
    eastConduit(g, ageWest, !!g.f.head1)
    northConduit(g, ageEast, !!g.f.bridge)
    heads[0](g, dt, last !== g, ageWest, 1)
    heads[1](g, dt, last !== g, ageEast, exposed)
    last = g
  }
}

// 浮桥落在四根箍木上，桥面拼板、铁包角、缆索、侧栏和灯座共同升降。
function deckSeal(a: Cast) {
  // 镂空的双鱼纹。木板从金属条之间露出，保留横向拼缝。
  for (const [r, c] of [
    [1.61, WEAR],
    [1.539, BRONZE],
    [1.34, WEAR],
    [1.297, COPPER],
    [0.253, BRIGHT],
  ]) {
    a.torus([0, 0.031, 0], r, r > 1 ? 0.024 : 0.018, c, undefined, r > 1 ? 52 : 18)
  }
  a.disk([0, 0.042, 0], 0.19, 0.026, 0.19, AGED, 8)
  a.box([0, 0.059, 0], 0.178, 0.014, 0.178, GOLD, [0, 0.785, 0])
  for (let j = 0; j < 24; j++) {
    const t = (j * TAU) / 24
    a.box([1.443 * sin(t), 0.044, 1.443 * cos(t)], 0.081, 0.03, 0.081, j % 3 === 0 ? GOLD : COPPER, [
      0,
      t + PI / 4,
      0,
    ])
    for (const s of [-1, 1])
      a.box([1.449 * sin(t + s * 0.081), 0.039, 1.449 * cos(t + s * 0.081)], 0.105, 0.021, 0.024, WEAR, [
        0,
        t + s * 0.081,
        0,
      ])
  }
  for (const sign of [-1, 1]) {
    const p = (x: number, z: number, h = 0.037): XYZ => [x * sign, h, z * sign]
    const curl = (path: [number, number, number][], c: number) => {
      const knots = path.map(([x, z, r]) => [x * sign, 0.034, z * sign, r] as Knot)
      a.cord(knots, c, 5, knots.length * 2)
    }
    curl(
      [
        [0.176, 1.071, 0.037],
        [0.66, 0.859, 0.059],
        [0.882, 0.47, 0.053],
        [0.871, -0.105, 0.037],
        [0.573, -0.681, 0.045],
        [0.237, -0.86, 0.024],
        [-0.175, -0.825, 0.005],
      ],
      BRIGHT
    )
    curl(
      [
        [-0.177, -0.825, 0.001],
        [0.359, -0.784, 0.035],
        [0.479, -0.582, 0.059],
        [0.385, -0.256, 0.04],
        [0.419, 0.127, 0.031],
        [0.658, 0.36, 0.05],
        [0.758, 0.758, 0.018],
      ],
      COPPER
    )
    curl(
      [
        [0.867, 0.221, 0.005],
        [1.09, 0.138, 0.039],
        [1.201, -0.08, 0.028],
        [1.158, -0.314, 0.004],
      ],
      WEAR
    )
    a.panel([p(0.111, 1.068), p(-0.357, 1.13), p(-0.175, 0.904), p(0.445, 0.903)], WEAR, 0.042)
    a.panel([p(0.486, 0.917), p(0.063, 0.966), p(-0.318, 0.618), p(0.227, 0.66)], COPPER)
    a.torus(p(0.565, -0.522, 0.035), 0.087, 0.025, WEAR, undefined, 12)
    for (let i = 0; i < 4; i++) {
      const n = i * 0.103
      curl(
        [
          [0.44, 0.084 + n, 0.006],
          [0.613, 0.026 + n, 0.023],
          [0.826, 0.084 + n, 0.007],
        ],
        i % 2 ? WEAR : BRONZE
      )
    }
  }
}

function buildPontoon() {
  const oak = new Cast(),
    a = new Cast(),
    rand = random(3541)
  const n = 38,
    pitch = 14 / n
  for (let i = 0; i < n; i++) {
    const z = -7 + pitch * (i + 0.5),
      d = pitch - rand(0.007, 0.016),
      y = rand(-0.005, 0.004)
    const color = [0x965d38, 0xa26942, 0x885836, 0x805036, 0x85563d, 0x91634b][i % 6]
    const split = i % 6 === 3
    if (split) {
      const x = rand(-2.85, 2.82)
      for (const s of [-1, 1]) {
        const len = 4 - x * s
        oak.box([x + s * len * 0.5, -0.101 + y, z], len - 0.015, 0.242, d, color, undefined, 0, [
          len * 0.33,
          0.504,
          rand(),
        ])
      }
    } else oak.box([rand(-0.022, 0.022), -0.101 + y, z], 8, 0.242, d, color, undefined, 0, [2.16, 0.64, rand()])
    for (const s of [-1, 1]) {
      a.box([s * 3.648, 0.031, z], 0.209, 0.046, d - 0.012, i % 2 === 0 ? BRONZE : AGED)
      a.disk([3.644 * s, 0.058, z], 0.032, 0.017, 0.04, COPPER, 6)
      if (i % 2 === 0) a.disk([1.97 * s, 0.027, z], 0.029, 0.015, 0.033, DARK, 6)
    }
  }
  for (const s of [-1, 1]) {
    const edge = s * 3.909
    oak.box([s * 3.69, -0.279, 0], 0.571, 0.34, 14, WOOD, undefined, 0, [0.36, 4.9, 0.35])
    oak.box([edge, 0.138, 0], 0.219, 0.285, 14, WOOD, undefined, 0, [0.4, 5, 0.31])
    a.box([edge, 0.267, 0], 0.237, 0.043, 14, COPPER)
    for (const dx of [1.702, 1.809, 3.508]) {
      a.box([dx * s, 0.032, 0], dx === 1.809 ? 0.069 : 0.024, 0.017, 14, dx === 1.809 ? BRONZE : WEAR)
    }
    for (let j = 0; j < 7; j++) {
      const z = (j - 3) * 2.264
      const end = abs(j - 3) === 3,
        light = j === 2 || j === 4
      const cap = light ? 0.974 : end ? 1.074 : 0.936
      const x = s * 3.909
      oak.box([x, 0.286, z], 0.26, 1.354, 0.259, end ? 0x78301c : WOOD)
      for (const y of [-0.311, 0.208, cap - 0.084]) {
        a.box([x, y, z], 0.302, 0.104, 0.309, BRONZE)
        a.box([x, y + 0.034, z], 0.305, 0.017, 0.313, BRIGHT)
      }
      a.box([x, cap, z], 0.335, 0.082, 0.329, COPPER)
      a.box([x - s * 0.135, 0.557, z], 0.034, 0.238, 0.161, AGED)
      a.box([x - s * 0.157, 0.557, z], 0.023, 0.098, 0.098, WEAR, [PI / 4, 0, 0])
      a.box([x + s * 0.112, -0.592, z], 0.197, 0.862, 0.237, AGED, [0, 0, -0.135 * s])
      a.box([x + s * 0.092, -0.681, z], 0.221, 0.066, 0.254, WEAR)
      a.rod([s * 3.119, -1.192, z], [x, 0.144, z], 0.092, COPPER, 0.087, 6)
      if (light) {
        a.disk([x, cap + 0.125, z], 0.198, 0.158, 0.136, AGED, 8)
        a.disk([x, cap + 0.178, z], 0.227, 0.049, 0.22, WEAR, 8)
        a.disk([x, cap + 0.317, z], 0.134, 0.254, 0.147, 0xffb12c, 8, undefined, 3.42)
        for (let k = 0; k < 4; k++) {
          const theta = PI / 4 + (k * PI) / 2
          a.box([x + 0.14 * sin(theta), cap + 0.31, z + 0.14 * cos(theta)], 0.029, 0.274, 0.031, BRONZE)
        }
        a.disk([x, cap + 0.454, z], 0.239, 0.053, 0.228, WEAR, 8)
        a.disk([x, cap + 0.518, z], 0.086, 0.099, 0.247, AGED, 8)
        a.bead([x, cap + 0.6, z], 0.048, 0.077, 0.048, BRIGHT, undefined, 0, -1)
      } else if (!end) {
        a.disk([x, cap + 0.093, z], 0.098, 0.12, 0.167, AGED, 8)
        a.bead([x, cap + 0.16, z], 0.089, 0.089, 0.089, WEAR, undefined, 0, -1)
      } else {
        // 回卷的翘角避开中央通行区域。
        const dir = j === 0 ? 1 : -1
        a.cord(
          [
            [x, cap, z, 0.144],
            [x + 0.043 * s, cap + 0.109, z + 0.062 * dir, 0.146],
            [x + 0.121 * s, cap + 0.249, z + 0.284 * dir, 0.084],
            [x + 0.061 * s, cap + 0.434, z + 0.438 * dir, 0.009],
          ],
          COPPER,
          8,
          9
        )
        a.bead([x - s * 0.124, cap + 0.134, z + 0.079 * dir], 0.031, 0.078, 0.081, JADE, undefined, 0.64, -1)
        a.torus([x, cap + 0.016, z], 0.146, 0.024, BRIGHT, undefined, 12)
      }
      if (j === 6) continue
      // 两根麻缆用下垂曲线穿过相邻柱孔。
      for (const row of [0, 1]) {
        const base = 0.537 + row * 0.31,
          sag = row ? 0.13 : 0.216
        oak.cord(
          [
            [edge, base, z, 0.031],
            [edge, base - sag * 0.74, z + 0.574, 0.031],
            [edge, base - sag, z + 1.132, 0.031],
            [edge, base - sag * 0.74, z + 1.69, 0.031],
            [edge, base, z + 2.264, 0.031],
          ],
          row ? 0xd09a5f : 0xb67f48,
          6,
          8
        )
      }
      const q = z + 1.132
      a.box([edge, 0.537, q], 0.096, 0.411, 0.092, BRONZE)
      a.box([edge, 0.53, q], 0.061, 0.214, 0.214, AGED, [PI / 4, 0, 0])
      a.box([edge - s * 0.047, 0.53, q], 0.021, 0.12, 0.12, BRIGHT, [PI / 4, 0, 0])
      for (const dx of [-0.068, 0.068]) a.box([edge, 0.71, q + dx], 0.113, 0.071, 0.044, WEAR)
    }
    for (const x of [1.16, 3.206]) {
      oak.disk([s * x, -1.157, 0], 0.573, 13.94, 0.559, 0x513722, 12, [PI * 0.5, 0, 0])
      for (let j = -2; j <= 2; j++) {
        const z = j * 3.11
        a.disk([s * x, -1.157, z], 0.586, 0.164, 0.582, BRONZE, 12, [PI * 0.5, 0, 0])
        oak.box([s * x, -0.447, z], 0.557, 0.564, 0.43, WOOD)
      }
    }
  }
  for (const n of [-6.74, -4.51, -2.27, 0, 2.27, 4.51, 6.74]) {
    oak.box([0, -0.404, n], 8.04, 0.41, 0.384, 0x694126, undefined, 0, [2.67, 0.36, rand()])
    for (const s of [-1, 1]) {
      for (const x of [2.31, 3.22]) {
        a.box([s * x, 0.034, n], 0.183, 0.019, 0.183, AGED, [0, PI / 4, 0])
        a.box([s * x, 0.045, n], 0.106, 0.012, 0.106, WEAR, [0, PI / 4, 0])
      }
    }
  }
  for (const s of [-1, 1]) {
    a.box([0, 0.034, 6.863 * s], 7.18, 0.031, 0.201, DARK)
    a.box([0, 0.051, 6.809 * s], 7.19, 0.014, 0.022, WEAR)
    a.box([0, 0.051, 6.919 * s], 7.19, 0.014, 0.022, WEAR)
    for (let j = -6; j <= 6; j++) a.box([j * 0.545, 0.064, 6.871 * s], 0.067, 0.016, 0.067, BRIGHT, [0, 0.785, 0])
    for (const x of [-1.58, 1.58]) {
      const dir = Math.sign(x)
      a.box([x, 0.053, 6.461 * s], 0.061, 0.029, 0.5, COPPER)
      a.box([x - dir * 0.37, 0.047, 6.234 * s], 0.794, 0.025, 0.041, WEAR)
      a.box([x - dir * 0.83, 0.059, 6.229 * s], 0.137, 0.031, 0.137, WEAR, [0, PI / 4, 0])
      a.box([x - dir * 0.83, 0.081, 6.229 * s], 0.072, 0.021, 0.073, AGED, [0, PI / 4, 0])
    }
  }
  deckSeal(a)
  return { brass: a.finish(), wood: oak.finish() }
}
function pontoon(parent: T.Object3D, m: Surfaces) {
  const root = group(parent, '沉钟 • 缆木浮桥', 0, 0, -177)
  const moving = group(root, '升降桥身')
  const boards = buildPontoon()
  piece(moving, boards.wood, m.wood, true)
  piece(moving, boards.brass, m.metal, true)
  const edges = [-1, 1].map((s) => {
    const drop = spray(root, m, 235, 13.75)
    drop.points.position.set(4.025 * s, -1.252, 0)
    const wash = eddy(root, m, 1.025, 8.15)
    wash.swirl.position.set(3.974 * s, -1.281, 0)
    const glow = [-1, 1].map((sign) => m.light(moving, [s * 3.908, 1.283, sign * 2.264], 1.36, 0xff9936, 0.26))
    return { drop, wash, glow }
  })
  let last: Journey | undefined,
    rest = 0
  return (g: Journey, dt: number) => {
    root.visible = g.rise > 0.001 && g.scene?.id !== 'water' && abs(g.d - 177) < 51
    if (!root.visible) {
      last = undefined
      return
    }
    const up = clamp(g.rise),
      u = smooth(up)
    rest = up < 1 ? 0 : last === g ? min(4, rest + dt) : 4
    last = g
    moving.position.y = -2.948 * (1 - u) + 0.054 * sin(up * PI * 3) * sin(up * PI)
    moving.rotation.z = 0.021 * sin(up * PI) * sin(up * PI * 3)
    const loaded = smooth((up - 0.194) / 0.347),
      settled = smooth((up - 0.823) * 1.88 + rest * 0.86)
    const force = loaded * (1 - settled)
    for (const { drop, wash, glow } of edges) {
      drop.set(force)
      wash.set(0.126 * loaded + force * 0.86)
      glow.forEach((lamp, i) => (lamp.material.opacity = (0.27 + 0.033 * sin(i * 4.78 + g.time * 3.489)) * loaded))
    }
  }
}

// 引水渠的两个水栅共用铸件。打开时先转绞轮，再以横轴为铰链抬起栅齿。
function sluiceParts() {
  const stone = new Cast(),
    rim = new Cast(),
    gate = new Cast(),
    wheel = new Cast()
  for (const side of [-1, 1]) {
    const x = side * 0.56
    stone.box([x, 0.083, 0], 0.488, 0.159, 0.654, 0x676962)
    stone.box([x, 0.183, 0], 0.39, 0.063, 0.564, 0x9d947f)
    stone.box([x, 0.51, 0], 0.308, 0.592, 0.394, 0x556066)
    stone.box([x, 0.804, 0], 0.389, 0.093, 0.532, 0x888977)
    rim.box([x, 0.256, 0], 0.347, 0.068, 0.462, BRONZE)
    rim.box([x, 0.742, 0], 0.349, 0.063, 0.453, COPPER)
    for (const s of [-1, 1]) {
      rim.box([x + s * 0.139, 0.507, 0.218], 0.027, 0.454, 0.035, WEAR)
      rim.box([x + s * 0.139, 0.507, -0.218], 0.027, 0.454, 0.035, WEAR)
      rim.box([x, 0.487, s * 0.223], 0.177, 0.18, 0.037, AGED, [0, 0, PI / 4])
      rim.box([x, 0.487, s * 0.249], 0.1, 0.1, 0.015, WEAR, [0, 0, PI / 4])
      rim.bead([x, 0.487, s * 0.267], 0.032, 0.034, 0.024, JADE, undefined, 0.77, -1)
    }
    rim.disk([x, 0.905, 0], 0.129, 0.083, 0.205, BRONZE, 8)
    rim.disk([x, 0.961, 0], 0.125, 0.031, 0.137, WEAR, 8)
    rim.disk([x, 1.012, 0], 0.086, 0.07, 0.126, AGED, 8)
    rim.bead([x, 1.088, 0], 0.078, 0.092, 0.078, COPPER)
    rim.cord(
      [
        [x, 1.138, 0, 0.063],
        [x + 0.071 * side, 1.223, 0, 0.05],
        [x + 0.159 * side, 1.309, 0, 0.008],
      ],
      BRIGHT
    )
    rim.box([side * 0.36, 0.176, 0], 0.056, 0.067, 1.497, BRONZE)
    for (const s of [-1, 1]) {
      stone.box([side * 0.386, 0.092, s * 0.56], 0.131, 0.136, 0.421, 0x616962)
      rim.box([side * 0.398, 0.127, s * 0.82], 0.139, 0.095, 0.085, WEAR)
      rim.cord(
        [
          [x, 0.719, s * 0.132, 0.073],
          [x + 0.026 * side, 0.52, s * 0.273, 0.061],
          [x + 0.074 * side, 0.333, s * 0.413, 0.047],
          [x + 0.135 * side, 0.231, s * 0.43, 0.017],
        ],
        BRONZE
      )
    }
  }
  rim.disk([0, 0.89, 0], 0.081, 1.144, 0.081, DARK, 10, [0, 0, PI / 2])
  rim.box([0, 1.006, 0], 0.887, 0.087, 0.198, AGED)
  rim.box([0, 1.054, 0], 0.883, 0.025, 0.201, WEAR)
  for (const side of [-1, 1]) {
    rim.cord(
      [
        [side * 0.383, 1.026, 0, 0.056],
        [side * 0.246, 1.1, 0, 0.039],
        [side * 0.121, 1.203, 0, 0.049],
        [side * 0.032, 1.228, 0, 0.021],
      ],
      COPPER,
      7,
      10
    )
    rim.torus([0, 1.117, side * 0.044], 0.123, 0.018, BRIGHT, [0, 0, 0], 16)
    rim.box([0, 1.113, side * 0.06], 0.121, 0.12, 0.026, JADE, [0, 0, 0.785], 0.96)
  }
  for (let i = -2; i <= 2; i++) {
    const x = 0.144 * i
    gate.disk([x, -0.408, 0], 0.027, 0.792, 0.031, AGED, 6)
    gate.disk([x, -0.805, 0], 0.034, 0.055, 0.014, WEAR, 6)
    gate.disk([x, -0.156, 0], 0.038, 0.041, 0.038, COPPER, 6)
    gate.torus([x, 0, 0], 0.087, 0.022, WEAR, [0, PI * 0.5, 0], 10)
  }
  for (const h of [-0.207, -0.609]) {
    gate.box([0, h, 0], 0.654, 0.066, 0.067, BRONZE)
    gate.box([0, h + 0.01, 0.041], 0.651, 0.016, 0.021, WEAR)
    for (let i = -2; i <= 2; i++) gate.bead([i * 0.144, h, 0.046], 0.013, 0.013, 0.012, BRIGHT, undefined, 0, -1)
  }
  gate.torus([0, -0.416, 0.039], 0.157, 0.018, COPPER, [0, 0, 0], 18)
  gate.box([0, -0.419, 0.069], 0.155, 0.156, 0.03, BRONZE, [0, 0, 0.785])
  gate.box([0, -0.419, 0.089], 0.094, 0.094, 0.021, RED, [0, 0, 0.785])
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3
    wheel.rod([0, 0, 0], [0.185 * sin(a), 0.185 * cos(a), 0], 0.018, BRONZE, 0.014, 6)
    wheel.bead([0.179 * sin(a), 0.179 * cos(a), 0], 0.034, 0.037, 0.047, WEAR, undefined, 0, -1)
  }
  wheel.torus([0, 0, 0], 0.183, 0.025, COPPER, [0, 0, 0], 22)
  wheel.disk([0, 0, -0.043], 0.06, 0.231, 0.062, WEAR, 10, [PI * 0.5, 0, 0])
  wheel.disk([0, 0.183, 0.073], 0.024, 0.147, 0.024, RED, 8, [PI * 0.5, 0, 0])
  wheel.bead([0, 0.183, 0.161], 0.029, 0.029, 0.023, GOLD)
  return { base: stone.finish(), brass: rim.finish(), hinge: gate.finish(), handle: wheel.finish() }
}

function sluice(parent: T.Object3D, m: Surfaces, parts: ReturnType<typeof sluiceParts>, i: number) {
  const anchor = i ? sites.grate2 : sites.grate1
  const root = group(parent, i ? '北栅 • 入渡口' : '南栅 • 纸船暂泊')
  root.position.copy(anchor)
  piece(root, parts.base, m.rock, true)
  piece(root, parts.brass, m.metal, true)
  const gate = piece(root, parts.hinge, m.metal, true)
  gate.position.set(0, 0.884, 0)
  const wheel = piece(root, parts.handle, m.metal, true)
  wheel.position.set(0.672, 0.774, 0.328)
  m.spot(root, [0, 0.009, 0], 3.031, 1.973, 0, 0.67)
  const latch = m.light(root, [0, 1.12, 0.117], 0.712, 0xffb850, 0.34)
  const drip = spray(root, m, 45),
    wash = eddy(root, m, 0.39, 2.03)
  drip.points.position.y = 0.044
  wash.swirl.position.y = 0.024
  return (g: Journey) => {
    root.visible = abs(g.d + anchor.z) < 29
    if (!root.visible) return
    const unlocked = i ? g.f.boat : g.f.grate1
    const age = !unlocked ? 0 : i === 0 && g.f.boat ? 100 : g.grateAge
    const turn = smooth(age / 0.43)
    gate.rotation.x = smooth((age - 0.053) / 0.376) * 1.386
    wheel.rotation.z = -turn * PI * 1.77
    const active = g.s >= 2 && g.s <= 6 && !g.f.tablet && !g.f.boat && (i === 0 ? !g.f.grate1 : !!g.f.grate1)
    latch.visible = active
    latch.material.opacity = 0.28 + 0.1 * sin(g.time * 4.1)
    const flood = age > 0.01 ? smooth(age / 0.321) * smooth((1.504 - age) / 1.194) : 0
    drip.set(flood * 0.69)
    wash.set(flood * 0.89)
  }
}

// 在每个转角加短二次曲线。沿弧长采样，过弯不瞬间转向，也不会在长直道间忽快忽慢。
function driftLine(first: V, end?: V) {
  const positions = [first.clone()]
  for (const [x, d] of marketCanal) if (d > -first.z && (!end || d < -end.z)) positions.push(P(x, d))
  if (end) positions.push(end.clone())
  const path = new T.CurvePath<V>()
  let a = first
  for (let j = 1; j < positions.length - 1; j++) {
    const prev = positions[j - 1],
      corner = positions[j],
      next = positions[j + 1]
    const lin = prev.distanceTo(corner),
      out = next.distanceTo(corner),
      bend = min(0.637, lin * 0.38, out * 0.38)
    const before = corner.clone().lerp(prev, bend / lin),
      after = corner.clone().lerp(next, bend / out)
    path.add(new T.LineCurve3(a, before))
    path.add(new T.QuadraticBezierCurve3(before, corner, after))
    a = after
  }
  path.add(new T.LineCurve3(a, positions[positions.length - 1]))
  path.getLength()
  return path
}
function distanceRatio(t: number) {
  const edge = 0.084
  t = clamp(t)
  if (t < edge) return (0.5 * t * t) / (edge * (1 - edge))
  if (t > 1 - edge) return 1 - (0.5 * (1 - t) * (1 - t)) / (edge * (1 - edge))
  return (t - 0.5 * edge) / (1 - edge)
}
function lanternSkiff(parent: T.Object3D, m: Surfaces) {
  const rig = group(parent, '纸船 • 灯火')
  const cradle = group(rig, '纸折舟')
  const sails = paperBoat(cradle, 0xffedce, 0x9f412e)
  sails.scale.setScalar(1.26)
  const basket = new Cast()
  basket.rod([0, 0.116, 0.238], [0, 0.4, 0.238], 0.009, COPPER)
  basket.disk([0, 0.243, 0.245], 0.064, 0.027, 0.054, WEAR, 8)
  basket.disk([0, 0.326, 0.245], 0.05, 0.133, 0.055, 0xffb230, 8, undefined, 4.25)
  basket.disk([0, 0.405, 0.245], 0.026, 0.037, 0.069, COPPER, 8)
  for (const s of [-1, 1]) basket.rod([s * 0.047, 0.258, 0.245], [s * 0.047, 0.391, 0.245], 0.005, DARK, 0.005, 5)
  basket.bead([0, 0.433, 0.245], 0.015, 0.021, 0.015, RED, undefined, 0, -1)
  piece(cradle, basket.finish(), m.metal, true)
  const fire = m.light(cradle, [0, 0.337, 0.252], 0.984, 0xff8b27, 0.48)
  const reflection = m.spot(rig, [0, 0.028, 0.31], 0.568, 1.76, 0xff9c3a, 0.35)
  const froth = eddy(rig, m, 0.314, 1.94),
    splash = spray(rig, m, 24)
  froth.swirl.position.set(0, 0.024, 0.432)
  splash.points.position.set(0, 0.038, 0.276)
  const northDock = sites.grate2.clone().add(new V(0, 0, 0.687))
  const longDrift = driftLine(sites.grate1.clone().add(new V(0, 0, 0.687)), northDock)
  const toHarbour = driftLine(northDock)
  const out = new V(),
    incoming = new V()
  return (g: Journey) => {
    const passed = g.f.boat,
      age = g.grateAge
    const route = passed ? toHarbour : longDrift
    const u = g.f.grate1 ? distanceRatio((age - 0.212) / (passed ? 1.868 : 6.48)) : 0
    const p = route.getPoint(u, rig.position)
    const close = abs(g.d + p.z) < 34
    rig.visible = !g.restored && close && (!passed || age < 2.251)
    if (!rig.visible) return
    const t = g.time
    route.getPoint(max(0, u - 0.005), incoming)
    route.getPoint(min(1, u + 0.005), out)
    const course = Math.atan2(incoming.x - out.x, incoming.z - out.z)
    const sway = sin(t * 1.968 + u) * 0.036
    rig.position.set(p.x + cos(course) * sway, 0, p.z - sin(course) * sway)
    rig.rotation.y = course
    const fade = passed ? smooth((2.245 - age) / 0.23) : 1
    cradle.scale.setScalar(max(0.001, fade))
    cradle.position.y = 0.028 + sin(t * 4.21) * 0.0067
    cradle.rotation.set(0.044 * sin(t * 3.79), 0.062 * sin(t * 2.26), 0.089 * sin(t * 3.38))
    fire.material.opacity = (0.559 + 0.126 * sin(t * 4.69) + 0.053 * sin(t * 14.65)) * fade
    reflection.material.opacity = fire.material.opacity * 0.527
    const underway = smooth(u * 21) * smooth((1 - u) * 21)
    froth.set((0.131 + underway * 0.431) * fade)
    splash.set(underway * 0.274 * fade)
  }
}
function market(parent: T.Object3D, m: Surfaces) {
  const root = group(parent, '银杏街 • 水栅与灯船')
  const parts = sluiceParts()
  const south = sluice(root, m, parts, 0),
    north = sluice(root, m, parts, 1)
  const skiff = lanternSkiff(root, m)
  return (g: Journey) => {
    root.visible = g.d > 60 && g.d < 171
    if (root.visible) {
      south(g)
      north(g)
      skiff(g)
    }
  }
}

export function createWaterworks(scene: T.Scene): (g: Journey, dt: number) => void {
  const m = surfaces()
  const parent = group(scene, '云阙 • 水工')
  const temple = fountains(parent, m),
    bridge = pontoon(parent, m),
    street = market(parent, m)
  return (g: Journey, dt: number) => {
    m.timer.value = g.time
    temple(g, dt)
    bridge(g, dt)
    street(g)
  }
}
