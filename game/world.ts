import { createWaterworks } from './waterworks'
import { placeRange } from './range'
import { createLocals } from './locals'
import { mountSwallow } from './swallow'
import * as T from 'three'
import {
  group,
  mesh,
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
  jade,
  pewter,
} from './craft'
import { V, P, columns, circleRadius, PI, clamp, dist, archHeight, pushOffset } from './core'
import { mountChimes } from './chimes'
import { obscuring } from './landmarks'
import { mountGates } from './passage'
import { Journey, sites } from './journey'
import { createBeast, createBell } from './beast'
import { leapMotion, rescueMotion } from './director'
import { rescue, wheel } from './carriage'
import { pushHandle } from './poses'
import { inscription, notice } from './finish'
const { sin, cos } = Math
export async function makeProps(scene: T.Scene, prepare?: (asset: T.Group) => void) {
  const training = placeRange(scene),
    waterworks = createWaterworks(scene)
  const things: { group: T.Group; at: V; update?: (g: Journey) => void; range: number }[] = []
  const place = (p: V, range = 50) => {
    const obj = group(scene)
    obj.position.copy(p)
    const meta = { group: obj, at: p, update: undefined as ((g: Journey) => void) | undefined, range }
    things.push(meta)
    return meta
  }
  const board = place(sites.board).group
  for (const s of [-1, 1]) {
    cyl(board, wood, 0.91 * s, 1.18, 0, 0.09, 2.4)
    cyl(board, gold, 0.91 * s, 2.37, 0, 0.131, 0.079)
  }
  box(board, wood, 0, 1.42, 0, 2, 1.54, 0.18)
  box(board, 0xeac592, 0, 1.42, 0.11, 1.66, 1.22, 0.042)
  for (const s of [-1, 1]) box(board, ink, 0, 2.25, s * 0.19, 2.36, 0.12, 0.48).rotation.x = s * 0.38
  mesh(board, new T.PlaneGeometry(1.66, 1.22), notice(), 0, 1.42, 0.134)
  for (const s of [-1, 1]) {
    box(board, gold, 0, 2.19, s * 0.415, 2.36, 0.031, 0.048)
    box(board, bronze, 0, 0.61, s * 0.076, 2.07, 0.081, 0.092)
    cyl(board, pewter, 0.912 * s, 0.17, 0, 0.156, 0.35, 0.188, 8)
    for (const y of [0.79, 2.02]) oval(board, bronze, 0.746 * s, y, 0.147, 0.025)
    for (let i = -8; i <= 8; i++) {
      cyl(board, ink, 0.14 * i, 2.25, 0.196 * s, 0.046, 0.47).rotation.x = PI / 2 + s * 0.38
      oval(board, gold, 0.14 * i, 2.164, 0.416 * s, 0.029, 0.026, 0.014)
    }
  }
  board.rotation.y = 0.16
  collapse(board)
  for (const [i, p] of columns.entries()) {
    const col = place(p).group,
      r = circleRadius(i),
      h = i < 3 ? 3.35 : i < 5 ? 2 : 2.65
    cyl(col, pewter, 0, 0.18, 0, r + 0.1, 0.36, r + 0.21, 8)
    cyl(col, i < 3 ? red : bronze, 0, h * 0.5, 0, r * 0.87, h, r, 12)
    for (const y of [0.34, 0.49, h - 0.41, h - 0.28, h - 0.08])
      cyl(col, gold, 0, y, 0, r * 1.04, 0.082, r * 1.04, 12)
    cyl(col, ink, 0, h + 0.1, 0, r * 1.05, 0.26, r * 1.17, 8)
    if (i < 3) {
      cyl(col, ink, 0, h + 0.45, 0, 0.07, 0.54, r * 1.54, 8)
      oval(col, gold, 0, h + 0.83, 0, 0.125, 0.21, 0.125)
    } else {
      for (let k = 0; k < 8; k++) {
        const u = group(col)
        u.rotation.y = (k * PI) / 4
        box(u, ink, 0, h / 2, r * 0.911, r * 0.58, h - 0.93, 0.065)
        seal(u, 0, h / 2, r * 0.96, r * 0.221, i < 5 ? red : gold)
      }
      band(col, gold, 0, h + 0.24, 0, 0.64, 0.027)
      if (i < 5) oval(col, 0xf1531d, 0, h + 0.27, 0, 0.55, 0.09, 0.55)
    }
    collapse(col)
  }
  const screen = place(sites.cloth)
  const curtain = group(screen.group)
  for (let i = 0; i < 12; i++) {
    box(curtain, i % 2 ? 0x822f1d : 0x962c17, 5.1, 1.7, 0, 10.2 / 12, 3.4, 0.074).position.x = 0.425 + i * 0.85
  }
  for (let i = 0; i < 5; i++) seal(curtain, 1.09 + 1.98 * i, 1.72, 0.066, 0.64, gold)
  collapse(curtain)
  screen.update = (g) => {
    const down = g.f.cloth && g.fighting && g.d >= 79 && g.d <= 147
    curtain.scale.y = down ? 0.87 : g.f.cloth ? 0.18 : 0.095
    curtain.position.y = down ? 0 : g.f.cloth ? 2.86 : 3.45
    curtain.visible = true
  }
  const chimes = mountChimes(scene)
  const chime = place(sites.bell)
  const b = createBell()
  chime.group.add(b)
  b.scale.setScalar(0.63)
  b.position.y = 2.56
  const stand = group(chime.group)
  for (const s of [-1, 1]) {
    cyl(stand, wood, 1.1 * s, 1.42, 0, 0.118, 2.85)
    cyl(stand, gold, 1.1 * s, 2.23, 0, 0.166, 0.124)
    cyl(stand, pewter, 1.1 * s, 0.14, 0, 0.276, 0.28, 0.36, 8)
  }
  box(stand, wood, 0, 2.68, 0, 3.16, 0.25, 0.24)
  collapse(stand)
  chime.update = (g) =>
    (b.rotation.z = g.trainingRing || g.rings.some((r) => r.chime) ? 0.38 * sin(g.time * 5) : 0.04 * sin(g.time))
  const lamp = place(sites.forge).group
  cyl(lamp, bronze, 0, 0.22, 0, 1, 0.44, 1.23, 8)
  cyl(lamp, ink, 0, 0.69, 0, 0.71, 0.56, 1, 8)
  cyl(lamp, gold, 0, 1.06, 0, 0.9, 0.19, 0.8, 8)
  oval(lamp, red, 0, 1.12, 0, 0.78, 0.19, 0.78)
  for (const s of [-1, 1]) box(lamp, pewter, 0.21 * s, 1.48, 0, 0.074, 1.35, 0.15).rotation.z = s * 0.39
  collapse(lamp)
  const relic = (pos: V, c: number) => {
    const stone = place(pos),
      ss = stone.group
    for (let k = 0; k < 3; k++)
      cyl(ss, k === 1 ? bronze : pewter, 0, k * 0.164 + 0.082, 0, 1 - k * 0.16, 0.17, 1.06 - k * 0.16, 8)
    box(ss, ink, 0, 1.37, 0, 0.95, 1.96, 0.44)
    for (const sign of [-1, 1]) box(ss, gold, 0.437 * sign, 1.44, 0, 0.06, 1.89, 0.51)
    mesh(
      ss,
      new T.PlaneGeometry(0.76, 1.8),
      inscription(c === red ? '故人庭' : '問劍碑', c !== red),
      0,
      1.428,
      0.236
    )
    cyl(ss, pewter, 0, 2.47, 0, 0.36, 0.34, 0.74, 4).rotation.y = PI / 4
    oval(ss, c, 0, 2.72, 0, 0.087, 0.19, 0.087)
    collapse(ss)
  }
  relic(sites.shade, red)
  relic(sites.tablet, jade)
  for (const p of [sites.shortcut, P(-4, 69)]) {
    const dock = place(p),
      ladder = dock.group
    for (const s of [-1, 1]) box(ladder, wood, 0.61 * s, 1.6, 0, 0.12, 3.2, 0.146)
    for (let j = 0; j < 8; j++) box(ladder, bronze, 0, 0.2 + 0.39 * j, 0.01, 1.3, 0.104, 0.15)
    for (const s of [-1, 1]) {
      box(ladder, pewter, 0.75 * s, 0.43, 0, 0.32, 0.86, 0.35)
      box(ladder, wood, 0.75 * s, 1.3, -0.26, 0.12, 2.7, 0.121).rotation.x = 0.33
      band(ladder, gold, 0.61 * s, 2.98, 0, 0.111, 0.023)
    }
    box(ladder, wood, 0, 3.23, 0, 2.08, 0.18, 0.62)
    ladder.rotation.x = -0.27
    collapse(ladder)
    dock.update = (g) => (ladder.visible = g.s === 6 && !g.f.tablet && (p === sites.shortcut || !!g.f.ladder))
  }
  const mast = place(sites.mast)
  line(mast.group, red, [0, 0.5, 0, 0, 2, 0, 0.2, 5, -2], 0.108)
  band(mast.group, gold, 0, 1.24, 0, 0.316, 0.082, false)
  mast.update = (g) => (mast.group.scale.y = g.f.mast ? 0.073 : 1)
  const gates = mountGates(scene)
  // 归钟桥以同一条曲线控制桥面、车轮、握杆和脚底的高度。
  const arch = place(P(0, 372), 51).group
  for (let j = 0; j < 40; j++) {
    const d = 362.25 + 0.5 * j,
      h = archHeight(d),
      a = Math.atan2(archHeight(d + 0.25) - archHeight(d - 0.25), 0.5)
    const segment = group(arch, 0, h + 0.012, 372 - d)
    segment.rotation.x = a
    for (let i = -3; i <= 3; i++) {
      box(segment, (i + j) % 2 ? 0x777270 : 0x716e6a, 1.934 * i, -0.139, 0, 1.932, 0.28, 0.503)
    }
    for (const s of [-1, 1]) {
      box(segment, bronze, s * 2.934, 0.006, 0, 0.088, 0.019, 0.51)
      box(segment, gold, s * 2.934, 0.018, 0, 0.026, 0.009, 0.511)
      box(segment, pewter, s * 6.59, 0.11, 0, 0.23, 0.22, 0.517)
      if (j % 4 === 1) {
        cyl(segment, pewter, s * 6.59, 0.589, 0, 0.136, 1.11, 0.144, 8)
        cyl(segment, bronze, s * 6.59, 1.14, 0, 0.166, 0.149, 0.174, 8)
        oval(segment, gold, s * 6.59, 1.27, 0, 0.104, 0.163, 0.104)
      }
      for (const y of [0.39, 1.02]) box(segment, pewter, s * 6.59, y, 0, 0.112, 0.113, 0.552)
    }
  }
  collapse(arch)
  const cart = place(P(0, 350), 79)
  const frame = group(cart.group),
    wheels: T.Group[] = []
  box(frame, wood, 0, 0.55, 0, 2.69, 0.36, 2.67)
  for (const s of [-1, 1]) {
    for (const n of [-1, 1]) {
      wheels.push(wheel(cart.group, 1.44 * s, 0.424, 0.93 * n, 0.42))
    }
    box(frame, wood, 1.04 * s, 0.59, 1.52, 0.119, 0.122, 1.35)
    box(frame, bronze, 1.04 * s, 0.78, 2.0, 0.109, 0.47, 0.095)
    for (const z of [-1.26, 1.26]) box(frame, bronze, 1.23 * s, 0.69, z, 0.19, 0.167, 0.18)
    for (const z of [-1, 0, 1]) seal(frame, 1.351 * s, 0.53, z, 0.088, gold).rotation.y = s * PI * 0.5
    box(frame, gold, 1.04 * s, 0.91, 2, 0.118, 0.051, 0.11)
  }
  const grip = group(cart.group, 0, pushHandle.y, pushOffset + pushHandle.z)
  for (const s of [-1, 1]) {
    cyl(grip, bronze, 1.04 * s, -0.06, 0, 0.049, 0.426)
    cyl(grip, gold, 1.04 * s, 0, 0, 0.083, 0.113).rotation.z = PI / 2
    cyl(grip, wood, 0.743 * s, 0, 0, 0.047, 0.792).rotation.z = PI / 2
    for (const dx of [0.12, 0.322, 0.42, 0.88])
      cyl(grip, gold, dx * s, 0, 0, dx < 0.335 ? 0.024 : 0.052, 0.022).rotation.z = PI / 2
  }
  cyl(grip, bronze, 0, 0, 0, 0.018, 0.7, 0.018, 24).rotation.z = PI / 2
  collapse(grip)
  collapse(frame)
  const mainBell = createBell()
  cart.group.add(mainBell)
  const rope = place(sites.rope),
    cord = group(rope.group)
  const staff = group(rope.group)
  for (const s of [-1, 1]) {
    box(staff, wood, s * 3.75, 3.72, -4, 0.341, 7.44, 0.39)
    for (const y of [0.13, 0.55, 6.73, 7.16]) box(staff, bronze, s * 3.75, y, -4, 0.412, 0.16, 0.48)
    box(staff, wood, s * 3.05, 6.71, -4, 0.25, 2.24, 0.25).rotation.z = s * 0.79
  }
  box(staff, wood, 0, 7.4, -4, 8.83, 0.36, 0.43)
  box(staff, bronze, 0, 7.22, -1.96, 0.21, 0.238, 4.44)
  for (const z of [0, -4]) {
    cyl(staff, bronze, 0, 7.25, z, 0.294, 0.2).rotation.z = PI / 2
    for (const s of [-1, 1]) band(staff, gold, s * 0.12, 7.25, z, 0.261, 0.049, false).rotation.y = PI / 2
  }
  line(staff, red, [1.17, 7.4, -3.95, 1.18, 6.53, -3.89, 1.21, 5.92, -4.05], 0.076)
  for (let j = 0; j < 7; j++)
    line(
      staff,
      red,
      [1.21, 5.94, -4.05, 1.21 + sin(j) * 0.064, 5.82, -4.05, 1.21 + sin(j) * 0.12, 5.64 + 0.1 * cos(j), -4.05],
      0.019
    )
  collapse(staff)
  line(cord, red, [0, 1.11, 0, 0, 6.75, 0, 0, 7.49, -0.07, 0, 7.5, -2, 0, 7.49, -3.96], 0.046)
  band(cord, gold, 0, 1.07, 0, 0.212, 0.044, false)
  for (const y of [1.34, 1.47, 1.64]) cyl(cord, gold, 0, y, 0, 0.083, 0.063)
  collapse(cord)
  const suspension = cyl(rope.group, red, 0, 4, -4, 0.067, 1)
  const winch = place(sites.winch).group
  for (const s of [-1, 1]) box(winch, wood, 0.63 * s, 0.56, 0, 0.135, 1.15, 0.49)
  cyl(winch, bronze, 0, 1, 0, 0.38, 1.89, 0.38).rotation.z = PI / 2
  for (let j = -2; j <= 2; j++) band(winch, red, j * 0.154, 1, 0, 0.4, 0.071).rotation.z = PI / 2
  collapse(winch)
  cart.update = (g) => {
    cart.group.visible = g.s === 7
    cart.group.position.z = -g.cartD
    const level = archHeight(g.cartD)
    cart.group.position.y = level
    grip.position.y = pushHandle.y + archHeight(g.cartD - pushOffset) - level
    grip.visible = !g.f.hoist || g.bellY < 0.18
    frame.rotation.x = Math.atan2(archHeight(g.cartD + 0.93) - archHeight(g.cartD - 0.93), 1.86)
    frame.visible = !g.f.hoist || g.bellY < 0.18
    for (const w of wheels) {
      w.visible = frame.visible
      w.position.y = archHeight(g.cartD - w.parent!.position.z) - level
      w.rotation.z = (g.cartD - 350) * 2.37
    }
    mainBell.position.set(0, 2.75 + g.bellY * 3.9, -5 * g.bellY)
    mainBell.rotation.z =
      g.scene?.id === 'home'
        ? 0.225 *
          sin((g.scene.age - 0.41) * 4.14) *
          clamp((g.scene.age - 0.41) * 4) *
          Math.exp(-g.scene.age * 0.22)
        : 0
  }
  rope.update = (g) => {
    cord.visible = !!g.f.push
    cord.position.y = g.scene?.id === 'home' ? -0.37 * clamp(Math.sin(Math.min(PI, g.scene.age * 3.3))) : 0
    suspension.visible = !!g.f.push
    const point = P(0, 4, 7.49),
      load = P(0, -1 + 5 * g.bellY, 2.75 + g.bellY * 3.9)
    suspension.position.copy(point).lerp(load, 0.5)
    suspension.scale.y = point.distanceTo(load)
    suspension.quaternion.setFromUnitVectors(new V(0, 1, 0), load.sub(point).normalize())
  }
  // 重用守兽模型，沿追逐路线演出，结尾则卸下巨钟。
  const friend = await createBeast()
  scene.add(friend.root)
  const residents = createLocals(scene, prepare),
    refuge = rescue(scene)
  const swallow = mountSwallow(scene)
  return (g: Journey, dt: number, eye: V) => {
    const hidden = obscuring(g, eye)
    training(g, dt)
    waterworks(g, dt)
    gates(g)
    chimes(g)
    for (const item of things) {
      const vis = dist(item.at, g.pos) < item.range && !hidden.has(item.at)
      item.group.visible = vis
      if (vis) item.update?.(g)
    }
    residents(g, dt)
    refuge(g)
    swallow(g, dt)
    if (g.scene?.id === 'water') {
      friend.root.visible = true
      friend.root.rotation.set(0, PI / 2, 0)
      friend.root.position.copy(leapMotion(g.scene.age))
      friend.update({ time: g.time, dt, speed: 3.9, action: 'pounce', t: 0.31 + 0.41 * g.scene.u, broken: 0 })
      return
    }
    if (g.scene?.id === 'shelter') {
      const q = rescueMotion(g.scene.age)
      friend.root.visible = true
      friend.root.position.copy(q.at)
      friend.root.rotation.y = -0.12
      friend.update({
        time: g.time,
        dt,
        speed: q.landing > 0.35 && q.away < 0.09 ? 0 : 4.1,
        action: q.landing > 0.35 && q.away < 0.09 ? 'stagger' : 'run',
        t: 0.34,
        broken: 0,
      })
      return
    }
    const run = g.s === 5 && g.d > 244,
      escort = g.s === 7,
      home = g.restored && g.d < 84 && g.d > 18
    friend.root.visible = run || escort || home
    if (friend.root.visible) {
      const walking = (run && g.d < 289) || g.pendingTravel
      friend.root.position.copy(
        run
          ? P(0, Math.min(g.d + 19, 303))
          : escort
            ? P(-3.75, Math.min(388, g.cartD + 1), archHeight(g.cartD + 1))
            : P(-5.46, 55)
      )
      friend.root.rotation.y = home ? -1.46 : run ? 0 : -0.26
      friend.update({
        time: g.time,
        dt,
        speed: walking ? (escort ? g.cartSpeed : Math.max(1, g.speed)) : 0,
        action: walking ? 'run' : home || !run ? 'bow' : 'stagger',
        t: walking ? 0 : 0.65,
        broken: run ? 0 : 3,
        free: !run,
      })
    }
  }
}
