import * as T from 'three'
import { Enemy, PI, clamp, dist } from './core'
import {
  group,
  box,
  cyl,
  oval,
  band,
  seal,
  line,
  collapse,
  bronze,
  ink,
  wood,
  gold,
  jade,
  red,
  pewter,
} from './craft'
import { drills } from './lesson'
import type { Journey } from './journey'
const { sin, cos } = Math

// 木人的轴承和底座留在地面，木偶受到挑击后沿竖轴飞起。
export function createDummy() {
  const root = new T.Group()
  const pivot = group(root, 0, 0.13, 0),
    body = group(pivot),
    helmet = group(pivot, 0, 1.72, 0)
  const arm = group(pivot, 0, 1.18, 0),
    plate = group(pivot),
    seed = group(pivot, 0, 1.05, -0.38)
  const eye = new T.MeshStandardMaterial({
    color: 0xffc35c,
    emissive: 0xed5715,
    emissiveIntensity: 1.3,
    metalness: 0.42,
  })
  cyl(body, wood, 0, 0.88, 0, 0.265, 1.37, 0.189, 24)
  for (let j = 0; j < 9; j++) {
    const a = group(body)
    a.rotation.y = (2 * PI * j) / 9
    box(a, ink, 0, 0.95, -0.251, 0.011, 1.12, 0.022)
    for (const y of [0.53, 1.37]) oval(a, gold, 0, y, -0.263, 0.018, 0.02, 0.022)
  }
  for (const y of [0.22, 0.41, 0.54, 1.37, 1.54]) {
    const r = y > 1.1 ? 0.291 : 0.265
    cyl(body, y === 0.54 || y === 1.37 ? red : bronze, 0, y, 0, r, 0.071, r, 24)
    band(body, gold, 0, y + 0.025, 0, r, 0.009)
  }
  for (let i = 0; i < 11; i++) band(body, i === 5 ? red : 0xc38a54, 0, 0.682 + i * 0.042, 0, 0.251, 0.0239)
  // 铜面额心、双眉、口中发出的流火。
  cyl(helmet, ink, 0, 0.035, 0, 0.205, 0.32, 0.148, 12)
  cyl(helmet, bronze, 0, 0.179, 0, 0.122, 0.193, 0.304, 12)
  for (let j = 0; j < 12; j++) {
    const a = (j * PI) / 6
    line(
      helmet,
      gold,
      [
        0.3 * sin(a),
        0.083,
        0.3 * cos(a),
        0.17 * sin(a),
        0.19,
        0.17 * cos(a),
        0.126 * sin(a),
        0.28,
        0.126 * cos(a),
      ],
      0.008
    )
  }
  band(helmet, gold, 0, 0.086, 0, 0.295, 0.017)
  cyl(helmet, gold, 0, 0.297, 0, 0.041, 0.085, 0.091)
  seal(helmet, 0, 0.185, -0.256, 0.064, gold)
  for (const s of [-1, 1]) {
    oval(helmet, eye, 0.086 * s, -0.008, -0.162, 0.051, 0.018, 0.018).rotation.z = s * 0.29
    line(helmet, gold, [0, 0.024, -0.202, 0.125 * s, 0.052, -0.157, 0.205 * s, 0.111, 0], 0.014)
    line(
      helmet,
      red,
      [0.178 * s, 0.024, 0, 0.219 * s, -0.11, 0.076, 0.25 * s, -0.272, 0.245, 0.28 * s, -0.342, 0.241],
      0.024
    )
  }
  cyl(arm, wood, 0, 0, 0, 0.068, 1.784).rotation.z = PI / 2
  for (const s of [-1, 1]) {
    for (const x of [0.36, 0.705, 0.889]) {
      cyl(arm, bronze, x * s, 0, 0, 0.097, 0.096, 0.097, 12).rotation.z = PI / 2
      cyl(arm, gold, x * s, 0, 0, 0.102, 0.014, 0.102, 12).rotation.z = PI / 2
    }
    line(arm, wood, [0.86 * s, 0, 0, 0.952 * s, 0, -0.125, 0.956 * s, 0, -0.438], 0.069)
    for (let i = 0; i < 8; i++) band(arm, i % 4 ? red : gold, 0.953 * s, 0, -0.227 - i * 0.03, 0.067, 0.018, false)
    oval(arm, bronze, 0.952 * s, 0, -0.468, 0.09, 0.09, 0.088)
  }
  for (let j = 0; j < 10; j++) {
    const u = group(plate)
    u.rotation.y = PI * j * 0.2
    box(u, pewter, 0, 0.96, -0.294, 0.183, 0.66, 0.039)
    for (const h of [0.726, 1.204]) box(u, gold, 0, h, -0.319, 0.189, 0.023, 0.013)
    for (const y of [0.725, 1.204]) oval(u, gold, 0, y, -0.338, 0.019)
    for (let i = 0; i < 2; i++)
      box(u, bronze, 0, 0.925 + i * 0.096, -0.321, 0.076, 0.076, 0.013).rotation.z = 0.785
  }
  for (const y of [0.66, 1.273]) {
    cyl(plate, bronze, 0, y, 0, 0.341, 0.079, 0.336, 24)
    band(plate, gold, 0, y, 0, 0.343, 0.018)
  }
  seal(seed, 0, 0, 0, 0.183, gold)
  oval(seed, eye, 0, 0, -0.012, 0.09, 0.09, 0.059)
  band(seed, red, 0, 0, 0, 0.192, 0.021, false)
  for (const node of [body, arm, plate, helmet, seed]) collapse(node)
  let elapsed = -1
  function update(e: Enemy, t: number, dt: number) {
    const u = e.timed,
      rebound = clamp(e.flash * 8),
      cast = e.state === 'fire',
      sweep = e.state === 'sweep'
    if (dt > 0) elapsed = t
    const sway = sin(elapsed * 1.42)
    seed.scale.setScalar(cast ? 1 + sin(PI * u) * 0.46 : 1)
    plate.visible = e.armor > 0
    eye.emissiveIntensity = 0.9 + rebound * 4 + (cast ? sin(PI * u) * 6 : 0.12 * sway)
    pivot.rotation.x = -rebound * 0.24 + (e.state === 'stagger' ? 0.45 * sin(u * PI) : 0) + 0.009 * sway
    helmet.rotation.y = -0.09 * sway
    helmet.rotation.x = cast ? 0.19 * sin(u * PI * 2) : 0
    arm.rotation.y = sweep ? (u < 0.4 ? -0.74 * sin((u / 0.4) * 1.57) : -0.74 + 4.38 * clamp((u - 0.4) / 0.48)) : 0
    arm.rotation.z = -0.07 * rebound
    seed.rotation.z = cast ? elapsed * 4 : 0.7 * sway
  }
  return { root, update }
}

export function placeRange(scene: T.Scene) {
  const places = drills.map((item) => {
    const root = group(scene)
    root.position.copy(item.at)
    const base = group(root)
    cyl(base, pewter, 0, 0.062, 0, 0.71, 0.121, 0.831, 8)
    for (const y of [0.133, 0.204]) cyl(base, bronze, 0, y, 0, 0.39, 0.068, 0.48, 16)
    cyl(base, ink, 0, 0.274, 0, 0.174, 0.17, 0.232, 16)
    band(base, gold, 0, 0.233, 0, 0.307, 0.021)
    for (let j = 0; j < 8; j++) {
      const a = (PI * j) / 4
      box(base, gold, 0.55 * cos(a), 0.121, 0.55 * sin(a), 0.076, 0.02, 0.076).rotation.y = a
    }
    for (const r of [1.04, 1.112]) band(base, gold, 0, 0.024, 0, r, 0.013)
    const gem = oval(base, jade, 0, 0.307, 0.193, 0.056)
    gem.scale.z = 0.025
    collapse(base)
    const idle = createDummy()
    const mock = new Enemy('post', 0, 0, 1)
    if (item.key === 'iron') mock.armor = 96
    idle.root.rotation.y = PI
    root.add(idle.root)
    return { root, item, idle, mock }
  })
  return (g: Journey, dt: number) => {
    for (const { root, item, idle, mock } of places) {
      root.visible = dist(root.position, g.pos) < 33 && g.s <= 6 && !g.f.tablet
      if (!root.visible) continue
      idle.root.visible = g.lesson?.item !== item
      if (idle.root.visible) idle.update(mock, g.time, dt)
    }
  }
}
