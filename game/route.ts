import type { Journey } from './journey'
import { P, face, dist, type Input } from './core'
/** 端到端路径只提交方向及战斗指令，不调整敌人、气血或任务状态。 */
export function* route(g: Journey, mask = 7, alt = false, skip = true, log = false) {
  const boat = !!(mask & 1),
    bell = !!(mask & 2),
    shade = !!(mask & 4)
  let actions = 0
  function* tick() {
    g.haste = !g.fighting
    g.tick(1 / 60)
    if (skip && g.scene && g.scene.age > 0.3) g.input('use')
    if (!Number.isFinite(g.pos.x + g.pos.z)) throw Error('位置无效')
    if (g.dead) throw Error('战败 ' + g.battle + ' ' + g.d)
    yield g
  }
  function press(k: Input) {
    g.input(k)
    actions++
  }
  function* goto(x: number, d: number, range = 0.52) {
    const p = P(x, d)
    // 首领战涵盖两个阶段、断绳与结算镜头，问剑难度下单场耗时更长。
    let left = d === 334 ? 7200 : 3000
    while ((dist(g.pos, p) > range || g.fighting || g.battle || g.scene) && --left > 0) {
      if (g.time > 2100) throw Error('time out')
      g.move.set(0, 0, 0)
      const e = g.enemies.filter((e) => e.alive).sort((e, k) => dist(g.pos, e.pos) - dist(g.pos, k.pos))[0]
      if (g.scene) {
        yield* tick()
        continue
      }
      if (e) {
        g.camYaw = face(g.pos, e.pos)
        const delta = dist(e.pos, g.pos) - e.radius
        if (!g.focus?.alive) press('lock')
        if (g.special) {
          if (delta < 2.25) press('left')
          else g.move.copy(e.pos).sub(g.pos)
        } else if (
          g.rings.some((q) => q.delay <= 0 && !q.passed && Math.abs(dist(q.center, g.pos) - q.r) < 1.45) &&
          g.dodgeCd <= 0
        )
          press('dodge')
        else if (g.health <= 54 && g.standing && g.meds) press('heal')
        else if (e.state === 'crush' && e.timed > 0.54 && e.timed < 0.64 && g.dodgeCd <= 0) press('dodge')
        else if (e.timed > 0.57 && e.timed < 0.64 && ['sweep', 'pounce'].includes(e.state) && g.standing)
          press('parry')
        // 低头时守兽鬃毛会占据更大的正面空间。第一式有效距离为 2.05 米。
        else if (delta > (e.kind === 'boss' && e.state === 'stagger' ? 1.83 : 1.52) || g.block(g.pos, e.pos)) {
          g.move.copy(e.pos).sub(g.pos)
          if (g.block(g.pos, e.pos) && delta < 8) g.move.x += 5
        } else if (g.power === 3 && g.f.smith && g.standing) press('ult')
        else if (g.standing || (g.t > 0.78 && g.action !== 'charge')) {
          if (e.armor || g.parryWon > 0) {
            press('right')
            press('release')
          } else press('left')
        }
      } else g.move.copy(p).sub(g.pos)
      g.move.y = 0
      g.move.normalize()
      yield* tick()
    }
    g.move.set(0, 0, 0)
    if (left <= 0)
      throw Error(
        'stuck ' +
          JSON.stringify([
            p,
            g.pos,
            g.objective,
            g.action,
            g.health,
            g.enemies.map((e) => [e.kind, e.life, e.armor, e.pos, e.state]),
          ])
      )
  }
  function* wait(seconds = 0.7) {
    g.move.set(0, 0, 0)
    for (let n = 0; n < seconds * 60; n++) yield* tick()
  }
  function* use() {
    yield* wait(0.7)
    if (!g.interact) throw Error('no interaction ' + JSON.stringify([g.pos, g.objective, g.options]))
    const a = g.interact.name
    if (log) console.log('→', a)
    press('use')
    yield* tick()
    while (g.scene) yield* tick()
  }

  const travel = function* (x: number, d: number, r = 0.52) {
    yield* goto(x, d, r)
  }
  function* west(back = false) {
    yield* travel(-11, back ? 154 : 72)
    yield* travel(-11, 109)
    yield* travel(-12.48, 113.1)
    if (bell) {
      yield* use()
      while (g.trainingRing) {
        const r = g.rings.find((r) => !r.passed && r.delay <= 0)
        if (r && dist(r.center, g.pos) - r.r < 1 && g.dodgeCd <= 0) {
          g.move.set(1, 0, 0)
          press('dodge')
          g.move.set(0, 0, 0)
        }
        yield* tick()
      }
      if (!g.f.bell) throw Error('双波未通过')
    }
    yield* travel(-11, 152)
  }
  function* east(back = false) {
    yield* travel(11, back ? 154 : 72)
    if (back) yield* travel(11, 110)
    yield* travel(14, 91)
    if (boat) yield* use()
    yield* travel(11, 115)
    yield* travel(10, 136)
    yield* travel(6, 135)
    if (boat) yield* use()
    yield* travel(11, 153)
  }
  yield* travel(-0.68, 7.25)
  yield* use()
  yield* travel(0, 64)
  if (alt) {
    yield* west()
    if (boat) yield* east(true)
  } else {
    yield* east()
    if (bell) yield* west(true)
  }
  yield* travel(-9.16, 159.93)
  yield* use()
  yield* use()
  yield* travel(9.16, 159.93)
  yield* use()
  yield* use()
  yield* use()
  yield* wait(2)
  yield* travel(0, 165)
  yield* travel(0, 194)
  yield* travel(0, 217)
  yield* travel(1.78, 236.45)
  yield* use()
  yield* travel(2.1, 238)
  if (shade) {
    yield* travel(-23, 235)
    yield* travel(-23.4, 233.73)
    yield* use()
    yield* travel(-23, 234)
    yield* travel(2.15, 235.68)
    yield* travel(2.55, 240)
  }
  yield* travel(2.42, 242)
  yield* travel(0, 250)
  yield* travel(4, 254)
  yield* travel(4, 265)
  yield* travel(-4, 273)
  yield* travel(-4, 283)
  yield* travel(3, 290)
  yield* use()
  yield* travel(0, 309)
  if (mask === 7) {
    yield* travel(-3.54, 308)
    yield* use()
    yield* travel(-3.7, 67.91)
    yield* use()
    if (!g.f.ladder || g.d < 306) throw Error('折返失败')
  }
  yield* travel(3.15, 312.61)
  yield* use()
  yield* travel(0, 334)
  yield* wait(1.8)
  yield* travel(0.13, 347.31)
  yield* use()
  yield* wait(10)
  yield* travel(-3.7, 386)
  yield* travel(-4.62, 388.71)
  yield* use()
  yield* wait(3)
  yield* travel(0, 387)
  yield* use()
  yield* wait(0.7)
  yield* travel(11, 79)
  yield* travel(11, 72)
  yield* travel(0, 65)
  yield* travel(0, 8)
  yield* use()
  yield* wait(0.5)
  if (!g.complete || g.s !== 8 || !!g.f.boat !== boat || !!g.f.bell !== bell || !!g.f.shade !== shade)
    throw Error('结局不符')
  return { alt, mask, actions, elapsed: g.time, score: g.score }
}
