import * as T from 'three'
import {
  group,
  box,
  oval,
  cyl,
  line,
  band,
  seal,
  collapse,
  ink,
  gold,
  bronze,
  wood,
  red,
  pewter,
  paper,
} from './craft'
import { P, PI, clamp } from './core'
import { rescueMotion } from './director'
import type { Journey } from './journey'
const { sin } = Math

// 运输车和逃难的篷车共用一副带铁箍的辐条木轮。
export function wheel(root: T.Group, x: number, y: number, z: number, r: number) {
  const base = group(root, x, y, z),
    n = group(base)
  base.rotation.y = PI / 2
  for (const [rad, width, c] of [
    [0.98, 0.055, pewter],
    [0.88, 0.075, wood],
    [0.96, 0.025, bronze],
    [0.2, 0.047, bronze],
  ]) {
    band(n, c, 0, 0, 0, r * rad, r * width, false)
  }
  cyl(n, wood, 0, 0, 0, r * 0.21, r * 0.49).rotation.x = PI / 2
  cyl(n, bronze, 0, 0, 0, r * 0.135, r * 0.59).rotation.x = PI / 2
  for (let j = 0; j < 12; j++) {
    const spoke = group(n)
    spoke.rotation.z = (j * PI) / 6
    box(spoke, wood, 0, r * 0.505, 0, r * 0.072, 0.729 * r, 0.105 * r)
    box(spoke, bronze, 0, r * 0.8, 0, r * 0.11, r * 0.086, r * 0.135)
    for (const side of [-1, 1]) oval(spoke, gold, 0, 0.885 * r, 0.075 * r * side, 0.022)
  }
  collapse(n)
  return n
}
export function rescue(scene: T.Scene) {
  const root = group(scene),
    body = group(root),
    wheels: T.Group[] = []
  for (const x of [-0.891, 0.891]) for (const z of [-0.79, 0.79]) wheels.push(wheel(root, x, 0.552, z, 0.552))
  for (const z of [-0.79, 0.79]) cyl(body, bronze, 0, 0.53, z, 0.076, 1.85).rotation.z = PI / 2
  for (let i = -4; i <= 4; i++) box(body, wood, 0.18 * i, 0.683, 0, 0.174, 0.15, 2.98)
  for (const s of [-1, 1]) {
    box(body, wood, s * 0.762, 0.7, -1.58, 0.131, 0.14, 5.68)
    box(body, bronze, s * 0.762, 0.7, -4.29, 0.155, 0.16, 0.163)
    for (let j = 0; j < 4; j++)
      box(body, j % 2 ? 0x8d5032 : wood, s * 0.75, 0.81 + j * 0.133, 0, 0.096, 0.128, 2.66)
    box(body, bronze, s * 0.751, 1.301, 0, 0.14, 0.07, 2.78)
    for (const z of [-1.27, -0.56, 0.56, 1.27]) {
      box(body, wood, s * 0.801, 1.008, z, 0.126, 0.679, 0.146)
      for (const y of [0.792, 1.229]) oval(body, gold, s * 0.873, y, z, 0.028, 0.037, 0.037)
      const lattice = group(body, s * 0.753, 1.61, z)
      cyl(lattice, wood, 0, 0, 0, 0.039, 0.57)
    }
    box(body, red, s * 0.76, 1.874, 0, 0.09, 0.12, 2.87)
    for (let i = -8; i <= 8; i++) oval(body, 0x296767, s * 0.843, 1.87, i * 0.161, 0.03, 0.11, 0.092)
    line(body, gold, [s * 0.852, 1.942, -1.38, s * 0.852, 1.934, 0, s * 0.852, 1.942, 1.38], 0.015)
  }
  box(body, wood, 0, 0.99, 1.245, 1.52, 0.47, 0.126)
  for (const i of [-1, 0, 1]) {
    const bag = group(body, i * 0.44, 0.998, 1.012)
    oval(bag, [0xad6249, 0xd9b073, 0x46647b][i + 1], 0, 0.117, 0, 0.274, 0.31, 0.376)
    band(bag, bronze, 0, 0.303, 0, 0.19, 0.017)
    cyl(bag, wood, 0, 0.388, 0, 0.12, 0.213, 0.054)
  }
  // 帘布被冲击掀开，车内能看见避难的孩子。
  for (const s of [-1, 1]) {
    for (let k = 0; k < 7; k++) {
      const x = (0.36 + k * 0.059) * s
      box(body, k % 2 ? 0x2f6365 : 0x34787a, x, 1.33, -1.19 + 0.03 * (k % 2), 0.072, 1.26, 0.058)
      box(body, gold, x, 0.823, -1.24, 0.073, 0.026, 0.018)
    }
    line(
      body,
      red,
      [s * 0.38, 1.74, -1.23, s * 0.41, 1.54, -1.32, s * 0.53, 1.42, -1.27, s * 0.76, 1.53, -1.24],
      0.024
    )
  }
  box(body, 0x316d72, 0, 1.92, -1.197, 1.52, 0.269, 0.123)
  box(body, gold, 0, 1.83, -1.274, 1.49, 0.021, 0.023)
  box(body, ink, 0, 1.23, 0.24, 1.42, 1.11, 0.09)
  oval(body, 0xb34131, 0, 1.04, -0.67, 0.294, 0.391, 0.19)
  oval(body, 0xe4ac86, 0, 1.444, -0.78, 0.216, 0.24, 0.21)
  oval(body, 0x271c20, 0, 1.535, -0.74, 0.238, 0.24, 0.222)
  for (const side of [-1, 1]) {
    oval(body, 0x271c20, side * 0.19, 1.718, -0.735, 0.09, 0.096, 0.084)
    oval(body, 0x251919, side * 0.078, 1.414, -0.976, 0.034, 0.024, 0.017)
    oval(body, paper, side * 0.078, 1.421, -0.99, 0.009)
    oval(body, 0xe7ae89, side * 0.184, 1.22, -1.028, 0.061, 0.057, 0.06)
    box(body, paper, side * 0.07, 1.135, -0.855, 0.053, 0.25, 0.052).rotation.z = -side * 0.69
  }
  box(body, wood, 0, 1.166, -1.012, 1.52, 0.13, 0.135)
  for (let j = 0; j < 13; j++) {
    const t = (j * PI) / 13,
      sz = 0.87
    const arc = group(body)
    arc.position.y = 1.91
    arc.rotation.z = t + PI / 26
    box(arc, j % 2 ? 0x327377 : 0x306867, sz, 0, 0, 0.056, 0.224, 2.82)
    for (const z of [-1.426, 0.03, 1.426])
      box(arc, z === 0.03 ? paper : wood, sz + 0.012, 0, z, 0.105, 0.228, 0.09)
    for (const z of [-1.264, 1.264]) box(arc, gold, sz + 0.033, 0, z, 0.013, 0.227, 0.023)
  }
  for (const side of [-1, 1]) {
    line(body, red, [side * 0.75, 1.95, 1.408, side * 0.67, 1.56, 1.466, side * 0.78, 1.11, 1.452], 0.064)
    cyl(body, gold, side * 0.78, 1.13, 1.44, 0.064, 0.12)
  }
  collapse(body)
  const beam = group(scene)
  box(beam, wood, 0, 0, 0, 8.8, 0.67, 0.82)
  for (const z of [-0.416, 0.416]) {
    box(beam, 0x9c3e22, 0, 0, z, 8.44, 0.47, 0.044)
    for (const y of [-0.205, 0.205]) box(beam, gold, 0, y, z, 0.01 + 8.1, 0.025, 0.055)
    for (let j = -5; j <= 5; j++) seal(beam, j * 0.71, 0, z * 1.071, 0.171, bronze)
  }
  for (const i of [-3.96, -3.66, -1.64, 1.64, 3.66, 3.96]) box(beam, bronze, i, 0, 0, 0.126, 0.736, 0.932)
  collapse(beam)
  return (g: Journey) => {
    const cut = g.scene?.id === 'shelter'
    const d = g.d
    root.visible = beam.visible = g.s === 5 && d > 255 && d < 306
    if (!root.visible) return
    const time = cut ? g.scene!.age : g.f.mast ? 7 : 0
    const walk = clamp((time - 1.56) / 4.4),
      plan = rescueMotion(time)
    root.position.copy(P(1.67, 296.3 + walk * 10.35))
    root.rotation.set(0.028 * sin(walk * 28), -0.029, 0.03 * sin(walk * 22))
    for (const w of wheels) w.rotation.z = walk * 18.75
    beam.position.copy(P(-0.96, 298.55, 6.14 - 2.21 * plan.landing - 2.68 * plan.away))
    beam.rotation.set(0.09 * plan.landing, 0.047, 0.13 * plan.landing - 0.48 * plan.away)
    if (plan.away > 0.98) {
      beam.visible = false
      root.visible = false
    }
  }
}
