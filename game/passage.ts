import * as T from 'three'
import {
  box,
  band,
  cyl,
  line,
  mesh,
  oval,
  seal,
  collapse,
  group,
  wood,
  gold,
  bronze,
  red,
  ink,
  jade,
} from './craft'
import { PI, clamp } from './core'
import { gates, halfD, halfX } from './gates'
import type { Journey } from './journey'
const { sin, cos, abs, max } = Math

function strikeMap() {
  const pad = document.createElement('canvas')
  pad.width = pad.height = 512
  const ctx = pad.getContext('2d')!
  const ramp = ctx.createLinearGradient(0, 0, 0, 512)
  for (const [offset, amount] of [
    [0, 0.89],
    [0.09, 0.42],
    [0.44, 0.23],
    [0.5, 0.47],
    [0.56, 0.23],
    [0.91, 0.42],
    [1, 0.89],
  ])
    ramp.addColorStop(offset, 'rgba(241,51,9,' + amount + ')')
  ctx.fillStyle = ramp
  ctx.fillRect(0, 0, 512, 512)
  ctx.strokeStyle = '#ff631a'
  ctx.shadowColor = '#fc3c00'
  ctx.shadowBlur = 14
  ctx.lineWidth = 4
  ctx.strokeRect(4, 4, 504, 504)
  ctx.strokeStyle = '#ffdda1'
  ctx.lineWidth = 1.8
  ctx.strokeRect(10, 10, 492, 492)
  ctx.translate(256, 256)
  for (let i = 0; i < 4; i++) {
    ctx.rotate(PI / 2)
    ctx.beginPath()
    for (const r of [242, 224]) {
      ctx.moveTo(-168, r)
      ctx.lineTo(-24, r)
      ctx.lineTo(0, r - 13)
      ctx.lineTo(24, r)
      ctx.lineTo(168, r)
    }
    ctx.moveTo(-168, 229)
    ctx.lineTo(-190, 229)
    ctx.lineTo(-208, 211)
    ctx.lineTo(-226, 229)
    ctx.moveTo(168, 229)
    ctx.lineTo(190, 229)
    ctx.lineTo(208, 211)
    ctx.lineTo(226, 229)
    ctx.stroke()
    ctx.fillStyle = 'rgba(255,152,63,.67)'
    for (let k = -4; k <= 4; k++) {
      ctx.beginPath()
      ctx.moveTo(k * 36 - 7, 213)
      ctx.lineTo(k * 36, 203)
      ctx.lineTo(k * 36 + 7, 213)
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.rotate(PI / 4)
  ctx.lineWidth = 2
  ctx.strokeRect(-37, -37, 74, 74)
  ctx.strokeRect(-42, -42, 84, 84)
  ctx.rotate(-PI / 4)
  ctx.font = 'bold 49px SimSun,serif'
  ctx.fillStyle = '#ffefc2'
  ctx.fillText('危', -24, 17)
  const t = new T.CanvasTexture(pad)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
function buildGirder(parent: T.Group, side: number) {
  const bar = group(parent)
  box(bar, wood, 0, 0, 0, 7.23, 0.68, 0.79)
  for (const s of [-1, 1]) {
    box(bar, red, 0, s * 0.285, 0, 7.28, 0.118, 0.851)
    box(bar, gold, 0, s * 0.23, 0.413, 7.24, 0.021, 0.022)
    box(bar, bronze, s * 3.28, 0, 0, 0.42, 0.73, 0.864)
    for (const x of [0.44, 2.72, 3.13, 3.43]) {
      box(bar, ink, x * s, 0, 0, 0.117, 0.768, 0.896)
      for (const y of [-0.22, 0, 0.22]) oval(bar, gold, x * s, y, 0.454, 0.037, 0.037, 0.021)
    }
    for (const dir of [-1, 1]) {
      const bracket = group(bar, s * 2.98, 0.284, 0.044 + dir * 0.16)
      box(bracket, bronze, -s * 0.22, 0.29, 0, 1.59, 0.19, 0.28)
      box(bracket, wood, -s * 0.42, 0.51, 0, 1.45, 0.15, 0.254)
      box(bracket, gold, s * 0.54, 0.301, 0, 0.053, 0.234, 0.303)
      box(bracket, wood, 0, 0, 0, 0.46, 0.58, 0.3).rotation.z = 0.34 * s
    }
    for (let i = 0; i < 5; i++) {
      const loop = band(bar, red, s * (1.91 + i * 0.067), 0, 0, 0.577, 0.046, false)
      loop.rotation.y = PI / 2
      loop.rotation.z = 0.09
    }
    line(bar, red, [s * 1.98, 0.43, 0.33, s * 2.5, 0.24, 0.46, s * 2.71, 0.14, 0.49, s * 3.22, -0.45, 0.52], 0.032)
    for (let i = 0; i < 5; i++)
      box(bar, gold, s * (0.69 + i * 0.235), 0, 0.41, 0.125, 0.125, 0.021).rotation.z = PI / 4
  }
  seal(bar, 0, 0, 0.423, 0.267, gold)
  collapse(bar)
  const straps = group(parent)
  for (const s of [-1, 1]) {
    line(straps, red, [2.06 * s, 5.1, 0, 1.96 * s, 5.69, 0.09, 2.54 * s, 6.24, 0.04], 0.059)
    band(straps, bronze, 2.06 * s, 5.04, 0, 0.168, 0.029, false)
  }
  collapse(straps)
  const splinters = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshStandardMaterial({ roughness: 0.78 }),
    58
  )
  splinters.frustumCulled = false
  splinters.castShadow = true
  parent.add(splinters)
  const temp = new T.Object3D()
  const parts = Array.from({ length: splinters.count }, (_, i) => {
    splinters.setColorAt(i, new T.Color([wood, red, wood, bronze, ink, wood][i % 6]))
    return {
      x: ((i % 13) - 6) * 0.51,
      vx: 2.3 * cos(i * 51.74),
      vz: sin(i * 7.253) * 5.22,
      up: 2.2 + 3.41 * abs(sin(i * 6.34)),
      length: i < 15 ? 0.825 + 0.32 * sin(i * 4.26) : 0.138 + 0.092 * cos(i * 4.55),
    }
  })
  return (time: number, impact: number) => {
    const until = impact - time,
      u = clamp((0.397 - until) / 0.397)
    const shake = time > 0 ? 0.044 + 0.08 * u : 0
    bar.visible = until > 0
    straps.visible = until > 0.375
    bar.position.set(shake * sin(26 * time) * 0.65, 4.96 - 4.57 * u * u + shake * sin(time * 41), 0)
    bar.rotation.set(0.043 + u * 0.51, 0.015 * side * sin(time * 22), 0.017 * side + shake * 0.42 * cos(32 * time))
    splinters.visible = until <= 0 && until > -1.42
    if (!splinters.visible) return
    const t = -until
    parts.forEach((p, i) => {
      const risen = t * p.up - 7.2 * t * t
      const lift = max(0, risen, 0.135 * sin(t * 19 + i))
      const f = clamp((1.41 - t) * 3.9)
      temp.position.set(p.x + p.vx * t, 0.067 + lift, p.vz * t)
      temp.rotation.set(t * 7.2, i * 6.61 + cos(i) * t * 5, side * (t * 6.92 + i) * max(0, 1 - t))
      temp.scale.set(p.length * f, (i < 15 ? 0.172 : 0.062) * f, (i < 15 ? 0.129 : 0.056) * f)
      temp.updateMatrix()
      splinters.setMatrixAt(i, temp.matrix)
    })
    splinters.instanceMatrix.needsUpdate = true
  }
}
function deck(parent: T.Group, x: number) {
  const ramp = group(parent, x, 0, 0)
  for (let i = 0; i < 30; i++) {
    const z = (i - 14.5) * 0.355,
      h = sin((PI * i) / 29) * 0.053
    box(ramp, wood, 0, h - 0.005, z, 1.52, 0.062, 0.286)
    for (const s of [-1, 1]) {
      box(ramp, i % 6 === 0 ? gold : bronze, s * 0.72, h + 0.037, z, 0.085, 0.089, 0.369)
      if (i % 3 === 0) cyl(ramp, gold, 0.582 * s, h + 0.035, z, 0.034, 0.025, 0.034, 6)
    }
    if (i % 6 === 3)
      for (const s of [-1, 1]) box(ramp, jade, s * 0.132, h + 0.031, z, 0.31, 0.017, 0.053).rotation.y = -s * 0.46
  }
  for (const s of [-1, 1])
    for (const z of [-5, 5]) {
      cyl(ramp, bronze, 0.821 * s, 0.419, z, 0.073, 0.86)
      band(ramp, gold, 0.821 * s, 0.75, z, 0.086, 0.017)
      oval(ramp, jade, 0.821 * s, 0.886, z, 0.101, 0.124, 0.101)
      line(ramp, red, [0.821 * s, 0.771, z, 0.841 * s, 0.555, z * 0.821, 0.825 * s, 0.23, z * 0.76], 0.022)
    }
  return collapse(ramp)
}
export function mountGates(scene: T.Scene) {
  const map = strikeMap()
  const assemblies = gates.map(({ d, x, lane, hit }, i) => {
    const area = group(scene, 0, 0, -d)
    const at = group(area, x)
    const girder = buildGirder(at, i === 0 ? 1 : -1)
    const mat = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
    const warning = mesh(at, new T.PlaneGeometry(halfX * 2, halfD * 2), mat, 0, 0.036, 0)
    warning.rotation.x = -PI / 2
    warning.castShadow = warning.receiveShadow = false
    const edge = new T.MeshBasicMaterial({
      color: 0xffc370,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    const closing = [-1, 1].map(() => {
      const stripe = mesh(at, new T.PlaneGeometry(halfX * 2, 0.062), edge, 0, 0.046, 0)
      stripe.rotation.x = -PI / 2
      stripe.castShadow = stripe.receiveShadow = false
      return stripe
    })
    const bypass = deck(area, lane)
    return (j: Journey) => {
      const t = j.beams[i]
      area.visible =
        (j.s === 5 && j.f.rush && !j.f.mast && abs(j.d - d) < 41 && t < hit + 1.41) ||
        (j.s === 5 && j.f['ladder' + i] && abs(j.d - d) < 28)
      if (!area.visible) return
      bypass.visible = !!j.f['ladder' + i]
      girder(t, hit)
      warning.visible = t > 0 && t < hit
      const k = clamp(t / hit)
      mat.opacity = 0.62 + 0.28 * k + 0.13 * sin(t * 22)
      edge.opacity = 0.5 + 0.49 * k
      for (const [n, w] of closing.entries()) {
        w.visible = warning.visible
        w.position.z = (n ? 1 : -1) * halfD * (1 - k)
      }
    }
  })
  return (j: Journey) => {
    for (const draw of assemblies) draw(j)
  }
}
