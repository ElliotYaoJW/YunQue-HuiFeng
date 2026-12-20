import { P, clamp, face, dist, V } from './core'
import type { Journey } from './journey'

// 前两门由玩家选择路线通过，第三门由割绳触发护车演出。警示和判定共用同一组尺寸。
export const gates = [
  { d: 260, x: -1.94, lane: 4.06, hit: 1.21, trigger: 5.12, side: '右' },
  { d: 278, x: 1.94, lane: -4.06, hit: 1.02, trigger: 4.78, side: '左' },
]
export const halfX = 3.72,
  halfD = 3.6,
  over = 4.1
export const entry = (i: number) => P(gates[i].lane, gates[i].d - 5.75)
export function planGates(j: Journey) {
  const i = gates.findIndex((a, n) => !j.f['through' + n] && j.d < a.d + over)
  if (i < 0) return
  const { side, d, lane } = gates[i]
  const bypass = j.f['ladder' + i]
  const safe = P(lane, d + over + 0.55)
  if (bypass) {
    const start = entry(i)
    j.task(
      '城墙侧梯',
      j.onLadder ? '稳住脚步，沿侧梯穿过门洞' : '靠近' + side + '边的青色侧梯，按 E 快速通过',
      j.onLadder || j.d > d - 4 ? safe : start
    )
    if (!j.onLadder)
      j.option(
        '走侧梯',
        start,
        () => {
          j.onLadder = { gate: i, end: P(lane, d + 5.32) }
          j.eventLock = 0.2
          j.interact = undefined
          j.start('run')
          j.pressed = false
          j.queued = undefined
          j.camYaw = 0
          j.beams[i] = Math.max(j.beams[i], 0.001)
          j.sound('rumble')
        },
        2.08
      )
    return
  }
  const away = j.beams[i] >= gates[i].hit
  const label = away ? '落梁已碎，继续追赶' : side + '侧安全，也可在横梁触地时闪避'
  j.task(i === 0 ? '第一门 · 侧闪' : '第二门 · 落梁', label, away ? P(0, d + over + 0.55) : safe)
}
function collapse(j: Journey, i: number, point: V) {
  const hp = j.health
  j.hurt(26, undefined, point, false)
  if (j.health === hp) return
  if (j.f['caught' + i]) j.f['ladder' + i] = true
  j.f['caught' + i] = true
  j.persist()
  if (j.dead) return
  j.eventLock = 0.84
  j.pressed = false
  j.queued = undefined
  j.after(0.69, () => {
    const b = gates[i]
    j.start('idle')
    j.pos.copy(P(0, b.d - 6.18))
    j.lastPos.copy(j.pos)
    j.beams[i] = 0
    j.yaw = j.camYaw = 0
    j.inv = 0.41
    j.freeze = 0
    j.ward = 0
    const open = j.f['ladder' + i]
    j.show(
      open ? '守军的侧梯已放下' : '横梁砸下来了',
      open ? '走近' + b.side + '边青色木梯按 E 通过。' : b.side + '边有空隙，也可以等横梁落下再穿过。',
      3
    )
  })
}
export function stepGates(j: Journey, dt: number) {
  for (let i = 0; i < gates.length; i++) {
    const b = gates[i]
    if (j.f['through' + i]) {
      j.beams[i] = Math.min(3, j.beams[i] + dt)
      continue
    }
    if (j.d > b.d - b.trigger && j.beams[i] <= 0) {
      j.beams[i] = 0.001
      j.sound('rumble')
    }
    if (j.beams[i] <= 0) continue
    const prev = j.beams[i]
    j.beams[i] = Math.min(3, prev + dt)
    if (prev < b.hit && j.beams[i] >= b.hit) {
      const point = P(b.x, b.d)
      j.sound('quake', point)
      if (Math.abs(j.d - b.d) <= halfD && Math.abs(j.pos.x - b.x) <= halfX && !j.onLadder) collapse(j, i, point)
    }
    if (j.d > b.d + over && j.wait <= 0 && !j.dead) {
      j.f['through' + i] = true
      j.mark(5, b.lane, b.d + over + 0.25, false)
    }
  }
  // 侧梯沿安全一侧快步通行，保留相机跟随、脚步声和落梁，免受二次伤害。
  if (!j.onLadder) return false
  const { gate, end } = j.onLadder
  const start = entry(gate),
    toStart = dist(j.pos, start)
  const target = j.d < -start.z - 0.04 || (j.d < -start.z + 0.2 && toStart > 0.35) ? start : end
  const gap = dist(j.pos, target)
  const step = Math.min(4.38 * dt, gap)
  j.time += dt
  j.age += dt
  j.lastPos.copy(j.pos)
  if (gap > 0.001) {
    j.yaw = face(j.pos, target)
    j.pos.lerp(target, clamp(step / gap))
  }
  j.speed = step / dt
  const u = clamp((j.d + start.z) / (start.z - end.z))
  j.pos.y = 0.055 * Math.sin(Math.PI * u)
  j.eventLock = 0.1
  if (dist(j.pos, end) < 0.035) {
    j.onLadder = undefined
    j.pos.y = 0
    j.eventLock = 0
    j.start('idle')
    j.yaw = j.camYaw = 0
  }
  return true
}
