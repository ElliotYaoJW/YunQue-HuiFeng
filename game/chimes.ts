import * as T from 'three'
import { band, box, bronze, collapse, cyl, gold, group, ink, jade, line, oval, red, wood } from './craft'
import { clamp, PI } from './core'
import type { Journey } from './journey'
const { cos, sin, abs, exp } = Math

// 风铃的摆动沿檐下传播。铜钟发出声波前，玩家能从两侧铃穗先读出方向。
export function mountChimes(scene: T.Scene) {
  const root = group(scene),
    rails = group(root),
    pattern = new T.Group()
  const anchors: { x: number; y: number; d: number; sign: number }[] = []
  for (const s of [-1, 1]) {
    const x = -12 + 5.51 * s
    for (const start of [96.3, 104.46, 112.62, 120.78]) {
      if (start === 96.3 || start === 120.78) {
        for (const d of [start, start + 8.16]) {
          cyl(rails, wood, x, 8.13, -d, 0.087, 4.26, 0.106, 9)
          for (const y of [6.07, 6.93, 9.87, 10.22]) cyl(rails, bronze, x, y, -d, 0.133, 0.111, 0.133, 10)
          oval(rails, gold, x, 10.39, -d, 0.097, 0.173, 0.097)
        }
      }
      line(rails, ink, [x, 9.92, -start, x - s * 0.12, 9.29, -start - 4.08, x, 9.92, -start - 8.16], 0.026)
      for (const h of [-1, 1]) anchors.push({ x: x - 0.081 * s, y: 9.451, d: start + 4.08 + 1.87 * h, sign: s })
    }
  }
  collapse(rails)
  cyl(pattern, red, 0, -0.212, 0, 0.026, 0.46)
  band(pattern, gold, 0, -0.356, 0, 0.061, 0.014, false)
  cyl(pattern, bronze, 0, -0.577, 0, 0.098, 0.353, 0.207, 10)
  cyl(pattern, ink, 0, -0.728, 0, 0.208, 0.046, 0.236, 10)
  oval(pattern, bronze, 0, -0.418, 0, 0.13, 0.09, 0.128)
  for (const [y, r] of [
    [-0.501, 0.13],
    [-0.672, 0.192],
    [-0.768, 0.223],
  ])
    band(pattern, gold, 0, y, 0, r, 0.014)
  for (let i = 0; i < 7; i++) {
    const a = (PI * 2 * i) / 7
    oval(pattern, gold, 0.172 * sin(a), -0.62, 0.172 * cos(a), 0.029)
  }
  cyl(pattern, gold, 0, -0.827, 0, 0.014, 0.22)
  oval(pattern, jade, 0, -0.908, 0, 0.078, 0.097, 0.078)
  box(pattern, red, 0, -1.207, 0, 0.136, 0.42, 0.018)
  for (const s of [-1, 1]) {
    box(pattern, gold, 0, -1.033, s * 0.013, 0.109, 0.016, 0.018)
    box(pattern, gold, 0, -1.15, s * 0.013, 0.061, 0.061, 0.01).rotation.z = 0.785
    box(pattern, gold, 0.058 * s, -1.242, 0, 0.007, 0.327, 0.022)
  }
  collapse(pattern)
  const parts = pattern.children.map((shape) => {
    const m = shape as T.Mesh
    const instanced = new T.InstancedMesh(m.geometry, m.material, anchors.length)
    instanced.frustumCulled = false
    instanced.receiveShadow = true
    root.add(instanced)
    return instanced
  })
  const tr = new T.Object3D()
  return (g: Journey) => {
    root.visible = g.d > 66 && g.d < 163 && g.pos.x < 1
    if (!root.visible) return
    anchors.forEach(({ x, y, d, sign }, i) => {
      const w = g.time * 2.1 + i * 3.16
      const elapsed = g.echoAge - abs(d - 114) * 0.056
      const swing = elapsed > 0 ? sin(elapsed * 7.1) * exp(-elapsed * 0.92) : 0
      tr.position.set(x, y, -d)
      tr.rotation.set(
        0.13 * sin(w) + 0.062 + 0.67 * swing * Math.sign(d - 114),
        sign * 0.55 + 0.21 * sin(w * 0.56),
        0.13 * cos(w * 0.82) + 0.17 * sign * clamp(swing)
      )
      tr.updateMatrix()
      for (const part of parts) part.setMatrixAt(i, tr.matrix)
    })
    for (const part of parts) part.instanceMatrix.needsUpdate = true
  }
}
