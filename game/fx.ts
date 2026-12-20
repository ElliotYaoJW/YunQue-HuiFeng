import * as T from 'three'
import { V, PI, clamp, fwd, dist, floor, attack, type Effect, type Ring, type Shot, type Enemy } from './core'
import { Journey } from './journey'
import { prepareWarning, warningFrame } from './telegraph'
import { tells } from './combat'
const { sin, cos, random, pow } = Math
const TAU = 2 * PI,
  up = new V(0, 1, 0),
  Axis = new V(0, 0, 1),
  white = 0xfff5d2,
  aqua = 0x65ffeb,
  amber = 0xffaf48
function canvas(make: (c: CanvasRenderingContext2D) => void, n = 128) {
  const b = document.createElement('canvas')
  b.width = b.height = n
  make(b.getContext('2d')!)
  const tex = new T.CanvasTexture(b)
  tex.colorSpace = T.SRGBColorSpace
  return tex
}
const bloom = canvas((c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [s, a] of [
    [0, 1],
    [0.07, 0.98],
    [0.18, 0.65],
    [0.45, 0.19],
    [0.73, 0.058],
    [1, 0],
  ])
    g.addColorStop(s, 'rgba(255,255,255,' + a + ')')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
})
const star = canvas((c) => {
  c.translate(64, 64)
  c.fillStyle = '#fff'
  c.beginPath()
  for (let i = 0; i < 16; i++) {
    let t = (i * PI) / 8,
      r = i % 2 ? 3 : i % 4 === 0 ? 64 : 21
    c.lineTo(r * cos(t), r * sin(t))
  }
  c.closePath()
  c.fill()
})
const ringtex = canvas((c) => {
  c.translate(128, 128)
  c.strokeStyle = '#fff'
  for (const [r, l] of [
    [116, 2],
    [110, 5],
    [84, 1],
  ]) {
    c.beginPath()
    c.arc(0, 0, r, 0, TAU)
    c.lineWidth = l
    c.stroke()
  }
  for (let i = 0; i < 64; i++) {
    c.rotate(PI / 32)
    c.fillStyle = '#fff'
    c.fillRect(-1, 89, 2, i % 4 === 0 ? 14 : 6)
  }
}, 256)
const sealtex = canvas((c) => {
  c.translate(384, 384)
  c.strokeStyle = c.fillStyle = '#fff'
  for (const [r, k] of [
    [363, 1],
    [358, 3],
    [338, 1],
    [301, 1],
    [296, 2],
    [166, 3],
    [117, 1],
  ]) {
    c.lineWidth = k
    c.beginPath()
    c.arc(0, 0, r, 0, TAU)
    c.stroke()
  }
  for (let i = 0; i < 8; i++) {
    c.rotate(PI / 4)
    c.save()
    c.translate(0, -175)
    c.lineWidth = 1.2
    c.beginPath()
    c.moveTo(0, 0)
    c.bezierCurveTo(0, -47, 23, -67, 49, -86)
    c.arc(0, 0, 99, -1.07, -2.07, true)
    c.bezierCurveTo(-23, -67, 0, -47, 0, 0)
    c.stroke()
    for (let k = -8; k <= 8; k++) {
      const x = k * 5.25
      c.beginPath()
      c.moveTo(0, -12)
      c.quadraticCurveTo(x * 0.26, -67, x, -96 + x * x * 0.005)
      c.stroke()
    }
    c.restore()
    for (let k = 0; k < 12; k++) {
      c.rotate(PI / 48)
      c.fillRect(-1, 344, k % 3 === 0 ? 4 : 1.38, k % 3 === 0 ? 12 : 8)
      if (k % 6 === 0) {
        c.beginPath()
        c.moveTo(-7, 320)
        c.lineTo(0, 327)
        c.lineTo(7, 320)
        c.lineTo(0, 313)
        c.closePath()
        c.fill()
      }
    }
    c.rotate(-PI / 4)
  }
}, 768)
export function shade() {
  const s = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      color: 0x100f23,
      transparent: true,
      map: bloom,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  )
  s.rotation.x = -PI / 2
  s.renderOrder = 2
  return s
}
export function soleShadows(scene: T.Scene) {
  const spots = [shade(), shade()]
  scene.add(...spots)
  const toe = new V(),
    heel = new V()
  return (feet: T.Object3D[], visible: boolean) => {
    for (const [i, spot] of spots.entries()) {
      spot.visible = visible
      if (!visible) continue
      const mat = feet[i].matrixWorld
      toe.set(0, -0.105, -0.193).applyMatrix4(mat)
      heel.set(0, -0.105, 0.063).applyMatrix4(mat)
      const ground = Math.min(toe.y - floor(toe.x, -toe.z), heel.y - floor(heel.x, -heel.z))
      const distance = clamp(ground / 0.34)
      const f = clamp(0.5 + (heel.y - toe.y) * 1.29, 0.18, 0.82)
      spot.position.lerpVectors(heel, toe, f)
      const { x, z } = spot.position
      const ramp = Math.atan2(floor(x, 0.18 - z) - floor(x, -0.18 - z), 0.36)
      spot.position.y = floor(x, -z) + 0.019
      const yaw = Math.atan2(heel.x - toe.x, heel.z - toe.z)
      spot.rotation.set(-PI / 2 + ramp, 0, yaw, 'XYZ')
      spot.scale.set(0.579 + 0.45 * distance, 0.915 + 0.52 * distance, 1)
      spot.material.opacity = 0.896 * (1 - distance) ** 2
      spot.visible = distance < 0.94
    }
  }
}
const stripe = canvas((c) => {
  const g = c.createLinearGradient(0, 0, 0, 128)
  for (const [n, a] of [
    [0, 0.01],
    [0.12, 0.25],
    [0.17, 0.08],
    [0.38, 0.26],
    [0.72, 0.74],
    [0.84, 1],
    [0.89, 0.44],
    [0.98, 0.09],
    [1, 0],
  ])
    g.addColorStop(n, 'rgba(255,255,255,' + a + ')')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  for (let i = 0; i < 27; i++) {
    c.fillStyle = 'rgba(255,255,255,' + 0.25 * random() + ')'
    c.fillRect(random() * 80, random() * 120, random() * 100, random() * 2)
  }
})
type RecordPt = { a: V; b: V; age: number }
type Particle = {
  at: V
  v: V
  ttl: number
  full: number
  g: number
  color: T.Color
  size: number
  layer: number
  seed: number
}
type Flash = { m: T.Mesh | T.Sprite; life: number; len: number; s: number; scale: number }
class Stroke {
  obj: T.Mesh
  pts: RecordPt[] = []
  alpha: Float32Array
  verts: T.BufferAttribute
  constructor(root: T.Object3D) {
    const n = 72,
      g = new T.BufferGeometry()
    const pos = (this.verts = new T.BufferAttribute(new Float32Array(n * 6), 3)),
      alphas = (this.alpha = new Float32Array(n * 2)),
      indices = []
    const uv = []
    for (let i = 0; i < n; i++) {
      uv.push(i / n, 0, i / n, 1)
      const k = i * 2
      if (i < n - 1) indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
    g.setIndex(indices)
    g.setAttribute('position', pos)
    g.setAttribute('opacity', new T.BufferAttribute(alphas, 1))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    const m = new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { t: { value: stripe }, ink: { value: new T.Color(aqua) } },
      vertexShader:
        'attribute float opacity; varying float fade; varying vec2 vUv; void main(){vUv=uv;fade=opacity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:
        'uniform sampler2D t; uniform vec3 ink;varying float fade; varying vec2 vUv; void main(){float x=texture2D(t,vUv).a; vec3 c=mix(ink,vec3(1.),smoothstep(.75,.95,x));gl_FragColor=vec4(c*1.43,x*fade);}',
    })
    this.obj = new T.Mesh(g, m)
    this.obj.frustumCulled = false
    this.obj.renderOrder = 8
    root.add(this.obj)
  }
  draw(a: V | undefined, b: V | undefined, dt: number, strong: boolean, color: number) {
    const duration = strong ? 0.25 : 0.15
    for (const p of this.pts) p.age += dt
    while (this.pts.length && this.pts.at(-1)!.age > duration) this.pts.pop()
    if (a && b) {
      const end = a.clone().lerp(b, strong ? 1.54 : 1.19),
        start = a.clone().lerp(b, 0.1)
      if (this.pts[0] && this.pts[0].b.distanceTo(b) > 4) this.pts.length = 0
      this.pts.unshift({ a: start, b: end, age: 0 })
    }
    const n = this.pts.length
    this.obj.visible = n > 1
    if (n < 2) return
    const mat = this.obj.material as T.ShaderMaterial
    mat.uniforms.ink.value.setHex(color)
    const count = Math.min(70, 4 * n)
    const first = new T.CatmullRomCurve3(this.pts.map((p) => p.a)),
      last = new T.CatmullRomCurve3(this.pts.map((p) => p.b))
    for (let j = 0; j < count; j++) {
      const t = j / (count - 1),
        v = first.getPoint(t),
        w = last.getPoint(t),
        k = j * 2
      v.lerp(w, t * t * 0.75)
      this.verts.setXYZ(k, v.x, v.y, v.z)
      this.verts.setXYZ(k + 1, w.x, w.y, w.z)
      this.alpha[k] = this.alpha[k + 1] = clamp(1 - t * 0.94 - this.pts[0].age / duration)
    }
    this.verts.needsUpdate = true
    this.obj.geometry.attributes.opacity.needsUpdate = true
    this.obj.geometry.setDrawRange(0, (count - 1) * 6)
  }
}
export class Effects {
  afterimage: Stroke
  root: T.Group
  trail: Stroke
  particles: Particle[] = []
  flashes: Flash[] = []
  batches: T.InstancedMesh[] = []
  dummy = new T.Object3D()
  light: T.PointLight
  direction = new V()
  kick = 0
  force = 0
  power = 0
  red = 0
  dark = 0
  zoom = 0
  actionTime = 0
  shake = true
  flare = true
  rich = true
  rings = new Map<Ring, T.Group>()
  shots = new Map<Shot, T.Group>()
  marks = new Map<Enemy, T.Group>()
  lastFoot = 0
  constructor(scene: T.Scene) {
    this.root = new T.Group()
    scene.add(this.root)
    this.trail = new Stroke(this.root)
    this.afterimage = new Stroke(this.root)
    this.light = new T.PointLight(aqua, 0, 10, 1.55)
    this.root.add(this.light)
    for (let i = 0; i < 3; i++) {
      const geo =
        i === 2 ? new T.TetrahedronGeometry(1) : i === 0 ? new T.OctahedronGeometry(1) : new T.PlaneGeometry(1, 1)
      const m =
        i === 2
          ? new T.MeshStandardMaterial({ roughness: 0.52, metalness: 0.26, flatShading: true })
          : new T.MeshBasicMaterial({
              transparent: true,
              blending: T.AdditiveBlending,
              map: i === 1 ? bloom : null,
              depthWrite: false,
              toneMapped: false,
            })
      const b = new T.InstancedMesh(geo, m, 900)
      b.setColorAt(0, new T.Color(0xffffff))
      b.frustumCulled = false
      b.count = 0
      b.renderOrder = i === 2 ? 4 : 9
      this.batches.push(b)
      this.root.add(b)
    }
  }
  clearNode(node: T.Group) {
    this.root.remove(node)
    node.traverse((a) => {
      if (a instanceof T.Mesh || a instanceof T.Sprite) {
        if (a instanceof T.Mesh) a.geometry.dispose()
        a.material.dispose()
      }
    })
  }
  sync(g: Journey, dt: number) {
    for (const [r, o] of this.rings)
      if (!g.rings.includes(r)) {
        this.clearNode(o)
        this.rings.delete(r)
      }
    for (const [s, o] of this.shots)
      if (!g.shots.includes(s)) {
        this.clearNode(o)
        this.shots.delete(s)
      }
    for (const [e, o] of this.marks)
      if (!e.alive || !g.enemies.includes(e) || !tells[e.state] || e.timed >= 0.65 || e.state !== o.name) {
        this.clearNode(o)
        this.marks.delete(e)
      }
    for (const r of g.rings) {
      if (r.delay > 0) continue
      let o = this.rings.get(r)
      if (!o) {
        o = new T.Group()
        o.position.copy(r.center)
        for (let i = 0; i < 4; i++) {
          const a = new T.Mesh(
            new T.RingGeometry(1 - i * 0.011, 1.009 - i * 0.011, 96),
            new T.MeshBasicMaterial({
              color: r.training ? aqua : i === 0 ? 0xff8916 : 0xffce4e,
              transparent: true,
              opacity: 0.94 - i * 0.16,
              side: T.DoubleSide,
              depthWrite: false,
              toneMapped: false,
            })
          )
          if (r.training || r.chime) {
            // 只让冲击波扫过廊面。超过栏杆的弧段不能悬在下街的空中。
            a.material.onBeforeCompile = (shader) => {
              shader.vertexShader =
                'varying vec3 bellWorld;\n' +
                shader.vertexShader.replace(
                  '#include <project_vertex>',
                  '#include <project_vertex>\nbellWorld=(modelMatrix*vec4(transformed,1.)).xyz;'
                )
              shader.fragmentShader =
                'varying vec3 bellWorld;\n' +
                shader.fragmentShader.replace(
                  '#include <opaque_fragment>',
                  'if (bellWorld.x < -18.05 || bellWorld.x > -5.95 || bellWorld.z>-93.94 || bellWorld.z < -132.05) discard;\n#include <opaque_fragment>'
                )
            }
          }
          a.rotation.x = -PI / 2
          a.position.y = 0.085 + i * 0.047
          o.add(a)
        }
        this.rings.set(r, o)
        this.root.add(o)
      }
      o.scale.set(r.r, 1, r.r)
    }
    for (const s of g.shots) {
      let o = this.shots.get(s)
      if (!o) {
        o = new T.Group()
        o.add(
          new T.Mesh(
            new T.IcosahedronGeometry(0.21, 1),
            new T.MeshBasicMaterial({ color: 0xffebbf, toneMapped: false })
          )
        )
        const lamp = new T.Sprite(
          new T.SpriteMaterial({
            map: bloom,
            toneMapped: false,
            color: 0xff691e,
            blending: T.AdditiveBlending,
            depthWrite: false,
          })
        )
        lamp.scale.setScalar(1.45)
        o.add(lamp)
        for (let i = 0; i < 3; i++) {
          const trail = new T.Mesh(
            new T.TorusGeometry(0.22 + 0.036 * i, 0.012, 4, 26),
            new T.MeshBasicMaterial({
              color: 0xffc273,
              transparent: true,
              opacity: 0.9 - 0.13 * i,
              depthWrite: false,
              toneMapped: false,
              blending: T.AdditiveBlending,
            })
          )
          o.add(trail)
        }
        o.userData.embers = 0
        this.root.add(o)
        this.shots.set(s, o)
      }
      o.position.copy(s.pos)
      o.quaternion.setFromUnitVectors(Axis, s.vel.clone().normalize())
      const orb = o.children[0] as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
      orb.material.color.setHex(s.back ? 0xbafff2 : 0xffebbf)
      const lamp = o.children[1] as T.Sprite
      lamp.material.color.setHex(s.back ? aqua : 0xff691e)
      lamp.scale.setScalar(1.32 + sin(g.time * 19) * 0.25)
      for (let i = 0; i < 3; i++) {
        const hoop = o.children[2 + i] as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
        hoop.material.color.setHex(s.back ? 0x64faff : 0xffbf68)
        hoop.position.z = -0.17 * i
        hoop.rotation.set(0.47 * cos(g.time * 11 + i), 0.39 * sin(g.time * 11 + i), g.time * 6)
      }
      o.userData.embers += dt * 60
      if (o.userData.embers >= 1) {
        const k = Math.floor(o.userData.embers)
        this.spray(s.pos, s.back ? aqua : 0xff6305, 3 * k, 2)
        o.userData.embers -= k
      }
    }
    for (const e of g.enemies) {
      if (!e.alive || !tells[e.state] || e.timed >= 0.65) continue
      let o = this.marks.get(e)
      if (!o) {
        o = prepareWarning(e)
        this.marks.set(e, o)
        this.root.add(o)
      }
      warningFrame(o, e, g.window)
    }
  }
  update(g: Journey, dt: number, camera: T.Camera, base: V, tip: V, cut = false) {
    const temp = this.dummy,
      counts = [0, 0, 0]
    this.sync(g, dt)
    const active = !cut && !!attack[g.action] && g.t > 0.115 && g.t < 0.85
    const big = ['counter', 'ult', 'heavy', 'sweep', 'slam'].includes(g.action)
    if (!cut && g.action === 'charge' && g.hold >= 0) {
      this.lightUp(tip, amber, g.t * 4)
      this.actionTime += dt * 60
      if (this.actionTime >= 1) {
        const n = Math.floor(this.actionTime)
        this.actionTime -= n
        if (g.t > 0.5) this.spray(tip, amber, 2 * n, 1)
      }
    }
    this.trail.draw(
      active ? base : undefined,
      active ? tip : undefined,
      dt,
      big,
      g.action === 'heavy' && g.charged ? amber : aqua
    )
    this.light.intensity *= Math.exp(-dt * 14)
    this.power *= Math.exp(-dt * 13)
    this.kick *= Math.exp(-dt * 14)
    this.red *= Math.exp(-dt * 4.3)
    this.dark *= Math.exp(-dt * 4)
    this.zoom *= Math.exp(-dt * 5)
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]
      f.life -= dt
      const t = f.life / f.len
      if (t <= 0) {
        this.root.remove(f.m)
        if (f.m instanceof T.Mesh) f.m.geometry.dispose()
        ;(f.m.material as T.Material).dispose()
        this.flashes.splice(i, 1)
        continue
      }
      const s = f.s * (0.61 + 0.72 * (1 - t))
      f.m.scale.set(s * f.scale, s, 1)
      ;(f.m.material as T.Material).opacity = t ** 0.77 * (this.flare ? 0.96 : 0.54)
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.ttl -= dt
      if (p.ttl <= 0) {
        this.particles.splice(i, 1)
        continue
      }
      const layer = p.layer,
        j = counts[layer]
      if (j >= 900) continue
      counts[layer]++
      const fade = clamp(p.ttl / p.full),
        s = p.size * pow(fade, 0.55)
      p.at.addScaledVector(p.v, dt)
      p.v.y -= p.g * dt
      const floorY = floor(p.at.x, -p.at.z) + 0.04
      if (p.at.y < floorY) {
        p.at.y = floorY
        p.v.multiplyScalar(0.52)
        p.v.y = Math.abs(p.v.y)
      }
      temp.position.copy(p.at)
      if (!layer) {
        temp.quaternion.setFromUnitVectors(Axis, p.v.clone().normalize())
        temp.scale.set(s, s, 0.035 + p.v.length() * 0.033)
      } else if (layer === 2) {
        temp.rotation.set(p.seed * 9 + g.time * 6, p.seed * 6, g.time * 4)
        temp.scale.set(s, s * 0.55, s * 0.92)
      } else {
        temp.quaternion.copy(camera.quaternion)
        temp.scale.setScalar(s)
      }
      temp.updateMatrix()
      this.batches[layer].setMatrixAt(j, temp.matrix)
      this.batches[layer].setColorAt(j, p.color)
    }
    this.batches.forEach((b, i) => {
      b.count = counts[i]
      b.instanceMatrix.needsUpdate = true
      if (b.instanceColor) b.instanceColor.needsUpdate = true
    })
  }
  reset() {
    this.trail.pts.length = this.afterimage.pts.length = 0
    this.afterimage.obj.visible = false
    this.particles = []
    this.kick = this.zoom = this.dark = this.power = this.red = this.light.intensity = 0
    this.flashes.forEach((f) => (f.life = 0))
    this.direction.set(0, 0, 0)
  }
  orb(at: V, color: number, s: number, life: number, sharp = false) {
    const o = new T.Sprite(
      new T.SpriteMaterial({
        color,
        map: sharp ? star : bloom,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        rotation: sharp ? 0.24 + random() * 0.51 : 0,
      })
    )
    o.position.copy(at)
    this.add(o, s, life, sharp ? 1.85 : 1)
  }
  add(m: T.Sprite | T.Mesh, s: number, life: number, scale = 1) {
    this.root.add(m)
    m.renderOrder = 10
    this.flashes.push({ m, s, life, len: life, scale })
  }
  floorRing(at: V, c: number, size: number, life: number, seal = false) {
    const m = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: seal ? sealtex : ringtex,
        color: c,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: T.DoubleSide,
      })
    )
    m.rotation.x = -PI / 2
    m.position.copy(at)
    m.position.y = floor(at.x, -at.z) + 0.075
    this.add(m, size, life)
  }
  arc(at: V, yaw: number, tilt: number, width: number, radius: number, color: number, life: number) {
    const g = new T.BufferGeometry(),
      n = 56,
      v = [],
      idx = [],
      uv = []
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        q = (t - 0.5) * width,
        span = Math.pow(sin(t * PI), 0.77)
      const s = radius * (0.93 + 0.12 * t)
      for (const r of [s, s - radius * 0.32 * span]) v.push(r * sin(q), 0, -r * cos(q))
      uv.push(t, 1, t, 0)
      const k = i * 2
      if (i < n) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
    g.setIndex(idx)
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    const o = new T.Mesh(
      g,
      new T.MeshBasicMaterial({
        transparent: true,
        map: stripe,
        color,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        toneMapped: false,
        depthWrite: false,
      })
    )
    o.position.copy(at)
    o.rotation.order = 'YXZ'
    o.rotation.y = yaw
    o.rotation.z = tilt
    this.add(o, 1, life)
  }
  spray(at: V, color: number, n: number, speed: number, dir?: V, rocks = false) {
    const count = Math.floor(n * (this.rich ? 1 : 0.36))
    for (let i = 0; i < count && this.particles.length < 1050; i++) {
      const seed = random(),
        layer = rocks && i % 4 === 0 ? 2 : i % 3 === 0 ? 1 : 0
      const v = new V(random() - 0.5, random() - 0.26, random() - 0.5)
      if (dir) v.addScaledVector(dir, random() * 0.7)
      v.normalize().multiplyScalar(speed * (0.26 + seed * 0.8))
      const ttl = (layer === 2 ? 0.81 : 0.24) + random() * 0.37
      const col = new T.Color(layer === 2 ? (i % 8 ? 0x664330 : 0xc58949) : color)
      if (layer !== 2) col.lerp(new T.Color(white), random() * 0.7)
      this.particles.push({
        at: at.clone(),
        v,
        color: col,
        ttl,
        full: ttl,
        g: layer === 2 ? 19 : 6.8,
        size: layer === 2 ? 0.09 + seed * 0.11 : layer === 1 ? 0.28 + seed * 0.25 : 0.014 + seed * 0.014,
        layer,
        seed,
      })
    }
  }
  lightUp(at: V, c: number, value: number) {
    this.light.color.setHex(c)
    this.light.position.copy(at)
    this.light.intensity = Math.min(70, Math.max(value, this.light.intensity))
  }
  hit(at: V, style: string, dir?: V) {
    if (dir) this.direction.copy(dir)
    else this.direction.set(0, 0, 0)
    const isBreak = style === 'break',
      big = isBreak || style === 'heavy',
      k = isBreak ? 1.5 : big ? 0.97 : style === 'armor' ? 0.63 : 0.43
    const col = style === 'armor' || isBreak ? amber : aqua
    this.kick = Math.max(this.kick, k)
    this.power = Math.max(this.power, k)
    this.orb(at, col, 2.2 * k, 0.183)
    this.orb(at, white, 2.72 * k, 0.13, true)
    this.spray(at, col, Math.round(67 * k), 7.6 * k, dir, isBreak)
    this.lightUp(at, col, k * 18)
    if (isBreak) {
      this.floorRing(at, amber, 6.9, 0.51)
      this.arc(at, dir ? Math.atan2(-dir.x, -dir.z) : 0, -0.6, 4, 1.65, 0xffd9a2, 0.34)
    }
  }
  guardRing(at: V, yaw: number) {
    const sigil = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: sealtex,
        color: 0xeeffed,
        opacity: 0.9,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
      })
    )
    sigil.position.copy(at).addScaledVector(fwd(yaw), 0.54)
    sigil.rotation.order = 'YXZ'
    sigil.rotation.y = yaw
    sigil.rotation.x = 0.17
    sigil.rotation.z = 0.45
    this.add(sigil, 2.26, 0.271)
  }
  event(e: Effect, g: Journey) {
    const { what: k, at, style } = e
    if (!at) return
    if (k === 'contact') this.hit(at, style!, e.dir)
    if (k === 'arrive' || k === 'defeat') {
      this.spray(at, k === 'defeat' ? amber : 0x9b739d, k === 'defeat' ? 42 : 19, 4.7, e.dir)
      this.floorRing(at, k === 'defeat' ? amber : 0xff5941, 3.18, 0.66)
    }
    if (k === 'phase' || k === 'sever' || k === 'home') {
      this.kick = 1.25
      this.power = 0.76
      this.orb(at, white, 6, 1.4)
      this.spray(at, amber, 189, 10, undefined, true)
      for (let j = 0; j < 3; j++) this.floorRing(at, amber, 11 + j * 5, 1.2 + j * 0.3)
    }
    if (k === 'dash' || k === 'echo' || k === 'perfect' || k === 'guard') {
      const p = at.clone()
      p.y += 0.48
      this.spray(p, aqua, k === 'dash' ? 18 : 48, k === 'dash' ? 3 : 6)
      if (k !== 'dash') {
        this.floorRing(at, white, 3.52, 0.46)
        this.orb(p, aqua, 2.35, 0.31, true)
        this.lightUp(p, aqua, 11)
      }
      if (k === 'guard') {
        this.hit(at, 'armor')
        this.arc(at, g.yaw, 0.15, 5.92, 1.76, white, 0.29)
        this.guardRing(at, g.yaw)
      }
      if (k === 'perfect') this.dark = 0.81
    }
    if (k === 'heal' || k === 'reward') {
      this.floorRing(at, aqua, 4, 0.82)
      this.spray(at, aqua, 52, 4, up)
      this.lightUp(at, aqua, 6)
    }
    if (k === 'pain') {
      if (e.dir) this.direction.copy(e.dir)
      this.kick = 0.89
      this.red = 0.76
      this.spray(at, 0xff4b26, 19, 4, e.dir)
    }
    if (k === 'enemyCut') {
      const p = at.clone()
      p.y += 0.85
      this.arc(p, e.source!.yaw, -0.24, style === 'sweep' ? 4.8 : 2.5, e.source!.radius + 1.45, 0xff753c, 0.31)
    }
    if (k === 'quake' || k === 'snap') {
      this.direction.set(0, 0, 0)
      this.kick = 1.31
      this.spray(at, amber, 63, 7, up, true)
      this.floorRing(at, 0xff9569, 8.8, 0.54)
    }
    if (k === 'ultimate') {
      this.dark = 1
      this.floorRing(at, aqua, 9.9, 1.18, true)
      this.spray(at, white, 61, 7, up)
    }
    if (k === 'slash') {
      const p = at.clone()
      p.y += 1 + g.air
      if (style === 'ult') {
        const n = e.amount!
        const fin = n === 3,
          arm = g.auto?.kind === 'boss',
          k = g.auto?.alive ? dist(g.pos, g.auto.pos) : 2.75
        const focus = p.clone().addScaledVector(fwd(g.yaw), clamp(k - (arm ? 1.4 : 0.35), 0.7, 4.7))
        this.kick = fin ? 1.63 : 0.34
        this.zoom = fin ? 0.95 : 0.51
        this.orb(focus, aqua, fin ? 2.65 : 1.77, 0.25)
        this.lightUp(focus, aqua, fin ? 19 : 10)
        this.spray(focus, fin ? amber : aqua, fin ? 148 : 58, 11, e.dir, fin)
        const fan = fin ? 5 : 2
        for (let i = 0; i < fan; i++) {
          const skew = fin ? (i / (fan - 1) - 0.5) * 1.72 : (n === 1 ? 0.78 : -0.68) + i * 0.09
          this.arc(
            p,
            g.yaw + 0.06 * i,
            skew,
            fin ? 3.78 : 2.81,
            2.83 + i * 0.74,
            i % 2 ? white : aqua,
            0.28 + random() * 0.15
          )
        }
        if (fin) {
          this.floorRing(at, 0xffda88, 14.2, 0.87, true)
          this.floorRing(at, aqua, 12.88, 0.46)
        }
      } else if (['sweep', 'launch', 'counter', 'riposte', 'slam', 'heavy', 'light3'].includes(style!)) {
        const sweep = style === 'sweep',
          lift = style === 'launch',
          heavy = style === 'heavy'
        this.arc(
          p,
          g.yaw,
          sweep ? 0.05 : lift ? 1.15 : heavy ? -0.87 : -0.31,
          sweep ? 5.5 : 2.7,
          style === 'counter' ? 3.35 : 2.45,
          heavy && g.charged ? amber : aqua,
          0.205
        )
        if (style === 'slam') this.floorRing(at, white, 6.8, 0.44)
      }
    }
  }
}
