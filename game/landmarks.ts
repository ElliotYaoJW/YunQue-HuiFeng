import { P, V, clamp, floor, dist } from './core'
import type { Journey } from './journey'
import { drills } from './lesson'

export const sites = {
  board: P(-2, 8),
  grate1: P(14, 91),
  grate2: P(6, 135),
  bell: P(-14, 114, 6),
  head1: P(-11, 161),
  head2: P(11, 161),
  winch: P(-5, 390),
  rope: P(0, 387),
  shade: P(-24, 232),
  tablet: P(4, 314),
  shortcut: P(-4, 309),
  mast: P(4, 290),
  cloth: P(5, 107),
  gong: P(0, 343),
  cart: P(0, 350),
  forge: P(0, 238),
  finish: P(0, 8),
}
type Body = { p: V; r: number; half: number; height: number; yaw: number; active?: (g: Journey) => boolean }
// 交互点通常位于模型内部。按立柱、青铜台座和横杆的尺寸构造圆或水平胶囊，
// 将人物止在可操作距离内，避免出招后直接穿过机关。半径包含人物的身体厚度。
const body = (p: V, r: number, height: number, half = 0, yaw = 0, active?: Body['active']): Body => ({
  p,
  r,
  height,
  half,
  yaw,
  active,
})
const blocks = [
  body(sites.board, 0.478, 2.45, 0.964, 0.16),
  body(sites.bell, 0.58, 2.76, 1.1),
  body(sites.head1, 1.58, 2.43),
  body(sites.head2, 1.58, 2.43),
  body(sites.shade, 1.09, 2.53),
  body(sites.tablet, 1.09, 2.53),
  body(sites.forge, 1.39, 1.36),
  body(sites.winch, 0.66, 1.32, 0.726),
  body(sites.mast, 0.448, 2.55, 0, 0, (g) => !g.f.mast),
  body(sites.shortcut, 0.52, 3.24, 0.69, 0, (g) => g.s === 6 && !g.f.tablet),
  body(P(-4, 69), 0.52, 3.24, 0.69, 0, (g) => g.s === 6 && !g.f.tablet && !!g.f.ladder),
  body(P(0, 350), 2.18, 4.33, 0, 0, (g) => g.s === 7 && !g.f.push && !g.pendingTravel),
  body(P(0, 386), 2.18, 4.33, 0, 0, (g) => g.s === 7 && !!g.f.push && !g.f.hoist),
  ...[-1, 1].map((s) => body(P(s * 3.75, 391), 0.53, 6.6)),
  ...drills.map((m) => body(m.at, 0.732, 1.94, 0, 0, (g) => g.s <= 6 && !g.f.tablet && g.lesson?.item !== m)),
]
export function collideScenery(g: Journey, dt: number) {
  if (g.pendingTravel || g.scene || g.onLadder || g.dead) return
  const pos = g.pos
  let changed = false
  for (const { p, r, half, yaw, active } of blocks) {
    if (Math.abs(p.z - pos.z) > r + 0.34 || Math.abs(p.x - pos.x) > r + half || (active && !active(g))) continue
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const u = clamp((pos.x - p.x) * c - (pos.z - p.z) * s, -half, half)
    let x = pos.x - p.x - u * c,
      z = pos.z - p.z + u * s
    const len = Math.hypot(x, z)
    if (len >= r) continue
    if (len < 0.0001) {
      x = 0
      z = 1
    }
    const ratio = r / (len < 0.0001 ? 1 : len)
    pos.x = p.x + u * c + x * ratio
    pos.z = p.z - u * s + z * ratio
    changed = true
  }
  if (changed) {
    pos.y = floor(pos.x, -pos.z)
    if (g.standing && dt > 0) g.speed = Math.min(g.speed, dist(g.pos, g.lastPos) / dt)
  }
}
// 仅在道具确实挡在镜头与人物之间时暂时隐藏。与墙体相机约束分开，防止特写突然贴脸。
export function obscuring(g: Journey, eye: V) {
  const result = new Set<V>()
  if (g.scene || g.pendingTravel) return result
  const root = g.pos,
    dx = eye.x - root.x,
    dz = eye.z - root.z,
    dy = eye.y - root.y - 1.26
  const length = dx * dx + dz * dz
  if (length < 1) return result
  for (const b of blocks) {
    if (Math.abs(b.p.z - root.z) > 13 || (b.active && !b.active(g))) continue
    const u = ((b.p.x - root.x) * dx + (b.p.z - root.z) * dz) / length
    if (u < 0.055 || u > 1.095 || root.y + 1.26 + dy * u > b.p.y + b.height + 0.13) continue
    const offsetX = root.x + dx * u - b.p.x,
      offsetZ = root.z + dz * u - b.p.z
    if (Math.hypot(Math.max(0, Math.abs(offsetX) - b.half), offsetZ) < b.r - 0.02) result.add(b.p)
  }
  return result
}
