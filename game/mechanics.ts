import { strict as assert } from 'node:assert'
import { entry, gates } from './gates'
import { drills } from './lesson'
import { Combat } from './combat'
import { Journey, sites } from './journey'
import { P, dist, face, fresh, Enemy, type Effect, type Input, type Save } from './core'

const steady = (g: Combat, n: number) => {
  for (let i = 0; i < n; i++) g instanceof Journey ? g.tick(1 / 60) : g.step(1 / 60)
}
const waitUntil = (g: Combat, test: () => boolean) => {
  for (let n = 0; n < 400 && !test(); n++) steady(g, 1)
  assert(test(), '状态超时 ' + g.action)
}
function empty(x = 0, d = 30) {
  const events: Effect[] = []
  const g = new Combat({ ...fresh(), x, d, flags: { smith: true } }, (e) => events.push(e))
  const target = (kind: Enemy['kind'] = 'kite', x0 = x, d0 = d + 1.86) => {
    const e = g.spawn(kind, x0, d0, 7)
    e.cd = 20
    e.set('hit', 25)
    return e
  }
  return { g, events, target }
}
function chain(g: Combat, seq: Input[]) {
  for (const k of seq) {
    if (!g.standing) waitUntil(g, () => g.standing || (g.t > 0.72 && g.freeze <= 0))
    g.input(k)
    if (k === 'right') g.input('release')
    steady(g, 1)
  }
  steady(g, 50)
}
function trace(freq: number) {
  const { g, target, events } = empty()
  target('smith')
  let time = 0,
    n = 0
  for (let frame = 0; frame < freq * 5; frame++) {
    time += 60 / freq
    while (time >= 1) {
      if ([1, 25, 48].includes(n)) g.input('left')
      if (n === 100) g.input('right')
      if (n === 143) g.input('release')
      if (n === 217) g.input('left')
      steady(g, 1)
      time--
      n++
    }
  }
  return [
    g.pos.toArray(),
    g.streak,
    g.power,
    g.enemies[0].life,
    g.enemies[0].armor,
    events.filter((e) => e.what === 'contact').map((e) => [e.text, e.style, e.amount]),
  ]
}
const tests: Record<string, () => void> = {
  '30/60/120 帧判定一致'() {
    const base = trace(60)
    assert.deepEqual(trace(30), base)
    assert.deepEqual(trace(120), base)
    assert((base[5] as unknown[]).length === 5)
  },
  轻三连和穿云剑势() {
    const { g, events, target } = empty()
    target()
    chain(g, ['left', 'left', 'left'])
    assert.equal(g.power, 1)
    assert.deepEqual(
      events.filter((e) => e.what === 'contact').map((e) => e.text),
      ['light1', 'light2', 'light3']
    )
  },
  回澜分群() {
    const { g, events, target } = empty()
    target()
    target('lantern', 1.29, 30)
    chain(g, ['left', 'right'])
    assert.equal(events.filter((e) => e.what === 'contact' && e.text === 'sweep').length, 2)
  },
  '轻敌浮空、追击、落斩'() {
    const { g, events, target } = empty()
    target()
    chain(g, ['left', 'left', 'right', 'left', 'right'])
    assert.equal(g.air, 0)
    assert.deepEqual(
      events.filter((e) => e.what === 'slash').map((e) => e.style),
      ['light1', 'light2', 'launch', 'air', 'slam']
    )
  },
  甲敌不浮空() {
    const { g, target } = empty()
    const e = target('smith')
    chain(g, ['left', 'left', 'right'])
    assert.equal(e.height, 0)
    assert.equal(g.launchT <= 0, true)
  },
  蓄斩和取消() {
    const { g, target } = empty()
    const e = target('smith')
    g.input('right')
    steady(g, 30)
    g.input('release')
    steady(g, 45)
    assert.equal(g.power, 1)
    assert.equal(e.armor, 54)
    g.input('right')
    steady(g, 14)
    g.input('dodge')
    assert.equal(g.action, 'dodge')
  },
  '空挥无顿帧、空放不扣剑势'() {
    const { g, events } = empty()
    g.power = 3
    g.input('ult')
    assert.equal(g.action, 'idle')
    assert.equal(g.power, 3)
    g.input('left')
    steady(g, 12)
    assert.equal(g.freeze, 0)
    assert(events.some((e) => e.what === 'miss'))
  },
  精准闪避输入保留和回锋换位() {
    const { g, events, target } = empty()
    const e = target('smith')
    const origin = g.pos.clone()
    g.move.set(1, 0, 0)
    g.input('dodge')
    steady(g, 6)
    g.hurt(15, e, e.pos)
    g.input('left')
    g.move.set(0, 0, 0)
    steady(g, 36)
    assert.equal(g.health, 100)
    assert.equal(g.saved.counters, 1)
    assert(events.some((e) => e.what === 'contact' && e.text === 'counter'))
    assert(dist(origin, g.pos) > 1)
  },
  空闪不送回锋() {
    const { g, target } = empty()
    target()
    g.input('dodge')
    steady(g, 30)
    g.input('left')
    assert.equal(g.action, 'light1')
  },
  听刃反斩() {
    const { g, target, events } = empty()
    const e = target('smith')
    g.input('parry')
    steady(g, 5)
    g.hurt(25, e, e.pos)
    g.input('right')
    g.input('release')
    steady(g, 40)
    assert.equal(g.health, 100)
    assert.equal(g.saved.parries, 1)
    assert.equal(g.power, 1)
    assert(events.some((e) => e.what === 'contact' && e.text === 'riposte'))
  },
  火球反弹() {
    const { g, target } = empty()
    const e = target('lantern', 0, 34)
    g.input('parry')
    g.shots.push({ owner: e, pos: P(0, 30.97, 1), vel: P(0, -9), age: 0, back: false })
    steady(g, 1)
    assert(g.shots[0].back)
    steady(g, 36)
    assert(e.life < e.max)
    assert.equal(g.health, 100)
  },
  落地钟波每圈只伤一次() {
    const { g } = empty()
    g.ring(g.pos)
    steady(g, 72)
    assert.equal(g.health, 83)
    g.ring(g.pos)
    steady(g, 72)
    assert.equal(g.health, 66)
  },
  危险圈不可听刃() {
    const { g, target } = empty()
    const e = target('boss', 0, 34)
    g.input('parry')
    g.hurt(23, e, e.pos, false)
    assert.equal(g.health, 77)
    assert.equal(g.saved.parries, 0)
  },
  '障碍物阻挡追袭、绝技和火球'() {
    const { g, target, events } = empty(7, 94.75)
    const e = target('lantern', 7, 97.27)
    assert(g.block(g.pos, e.pos))
    g.power = 3
    g.input('ult')
    assert.equal(g.power, 3)
    g.input('left')
    steady(g, 14)
    assert.equal(events.filter((e) => e.what === 'contact').length, 0)
    g.shots.push({ owner: e, pos: P(7, 97.1, 1), vel: P(0, -9), age: 0, back: false })
    steady(g, 20)
    assert.equal(g.health, 100)
    assert.equal(g.shots.length, 0)
  },
  '绝技三次判定、多个目标只计一次费用'() {
    const { g, target, events } = empty()
    target('kite', -1, 33)
    target('lantern', 1, 33)
    g.power = 3
    g.input('ult')
    steady(g, 105)
    assert.equal(g.power, 0)
    assert.equal(g.saved.ultimates, 1)
    assert.equal(g.health, 100)
    assert.equal(events.filter((e) => e.what === 'contact').length, 6)
  },
  '首领破甲左右、双结转场、最后一剑'() {
    for (const side of [1, 2]) {
      const { g, target } = empty()
      const e = target('boss', 0, 34)
      g.arm = side
      g.deal(e, 150, 800, 'heavy')
      assert.equal(e.broken, side)
      assert.equal(e.life, e.max)
      assert.equal(e.state, 'stagger')
      g.ring(e.pos, e)
      g.deal(e, e.max, 0, 'heavy')
      assert.equal(e.phase, 2)
      assert.equal(e.side, 3 - side)
      assert.equal(e.life, e.max / 2)
      assert(!g.rings.length)
      e.set('idle')
      g.deal(e, 100, 999, 'heavy')
      g.deal(e, e.max, 0, 'heavy')
      assert(g.special)
      const hp = g.health
      g.hurt(200, e, e.pos)
      assert.equal(g.health, hp)
    }
  },
  换势和剑影闪避时不消耗绝技() {
    for (const k of ['boss', 'shade'] as const) {
      const { g, target } = empty()
      const e = target(k, 0, 33)
      if (k === 'boss') e.set('bow', 2.35)
      else e.grace = 0.38
      g.power = 3
      g.input('ult')
      steady(g, 15)
      assert.equal(g.power, 3)
      assert.equal(g.saved.ultimates, 0)
      e.grace = 0
      e.set('idle')
      g.input('ult')
      assert.equal(g.power, 0)
      assert.equal(g.saved.ultimates, 1)
    }
  },
  远处钟波闪避成功但不给换位提示() {
    const { g, target } = empty()
    const e = target('boss', 0, 47)
    g.input('dodge')
    g.hurt(17, e, e.pos, false)
    assert(g.perfect)
    assert(!g.counterTarget)
    e.pos.z = -34
    assert.equal(g.counterTarget, e)
    e.set('bow', 2)
    assert(!g.counterTarget)
  },
  '三座木人桩使用实战判定，离场不污染主线成绩'() {
    for (const item of drills) {
      const g = new Journey(
        {
          ...fresh(),
          x: item.at.x,
          d: -item.at.z - 1.5,
          stage: 5,
          flags: { bridge: true, apprentice: true, smith: true },
        },
        () => {}
      )
      g.health = 39
      g.meds = 1
      g.power = 1
      assert(g.interact?.name.includes(item.label))
      g.input('use')
      steady(g, 2)
      assert(g.lesson?.item.key === item.key)
      if (item.key === 'air') {
        chain(g, ['left', 'left', 'right', 'left', 'right'])
      } else if (item.key === 'iron') {
        g.input('right')
        steady(g, 33)
        g.input('release')
        steady(g, 51)
        assert.equal(g.enemies[0].armor, 28)
        chain(g, ['right'])
      } else {
        steady(g, 200)
        assert.equal(g.health, 39)
        for (let k = 0; k < 2; k++) {
          waitUntil(g, () => g.shots.some((s) => !s.back && dist(s.pos, g.pos) < 1.72))
          g.input('parry')
          waitUntil(g, () => g.lesson!.parries > k)
        }
      }
      assert(g.lesson.passed, item.key + ' 未能正确结算')
      g.input('use')
      assert.equal(g.health, 39)
      assert.equal(g.meds, 1)
      assert.equal(g.power, 1)
      assert.equal(g.streak, 0)
      assert(!g.fighting)
      assert(!g.lesson)
      assert.equal(g.saved.parries, 0)
      assert.equal(g.saved.best, 0)
      assert.equal(g.saved.kills, 0)
      assert(!g.battle)
      assert(!g.shots.length)
    }
  },
  '走跑切换、贴墙与松键急停'() {
    const { g } = empty(0, 2)
    g.move.set(0, 0, -1)
    steady(g, 30)
    assert(Math.abs(g.speed - 1.62) < 0.001)
    g.haste = true
    steady(g, 25)
    assert(Math.abs(g.speed - 5.28) < 0.001)
    g.move.set(0, 0, 0)
    steady(g, 12)
    assert.equal(g.speed, 0)
    g.move.set(1, 0, 0)
    steady(g, 100)
    assert.equal(g.speed, 0)
  },
  '急转不会先背向滑行，行走到跑步保持响应'() {
    const { g } = empty()
    g.move.copy(P(0, -1))
    steady(g, 4)
    assert(g.pos.z < -29.98 && g.pos.z > -30.03)
    steady(g, 20)
    assert(g.pos.z > -29.71 && g.speed > 1.5)
    g.haste = true
    steady(g, 16)
    assert(g.speed > 5)
  },
  '落梁失手回到近门，二次开启侧梯且重载仍在'() {
    for (const [i, b] of gates.entries()) {
      let j = new Journey(
        { ...fresh(), stage: 5, x: 0, d: b.d - 6.19, flags: { rush: true, smith: true } },
        () => {}
      )
      j.move.copy(P(0, 1))
      waitUntil(j, () => j.wait > 0)
      assert.equal(j.health, 74)
      waitUntil(j, () => j.wait <= 0)
      assert(Math.abs(j.d - b.d + 6.18) < 0.06)
      waitUntil(j, () => j.wait > 0)
      assert.equal(j.health, 48)
      assert(j.f['ladder' + i] && !j.f['through' + i])
      j = new Journey(j.checkpoint, () => {})
      assert(j.f['ladder' + i])
      j.pos.copy(entry(i))
      steady(j, 2)
      assert.equal(j.interact?.name, '走侧梯')
      j.input('use')
      assert(j.onLadder)
      waitUntil(j, () => !j.onLadder)
      assert(j.d > b.d + 5 && j.f['through' + i] && j.health === 100)
      const copy = new Journey(j.checkpoint, () => {})
      assert(copy.d > b.d + 4 && copy.beams[i] === 3)
    }
  },
  '横梁落点可用闪避无敌帧通过，过门后不重复触发'() {
    for (const [i, b] of gates.entries()) {
      const j = new Journey(
        { ...fresh(), stage: 5, x: 0, d: b.d - 3, flags: { rush: true, smith: true } },
        () => {}
      )
      j.beams[i] = b.hit - 0.09
      j.move.copy(P(0, 1))
      j.input('dodge')
      steady(j, 21)
      assert.equal(j.health, 100)
      j.haste = true
      steady(j, 88)
      assert(j.f['through' + i] && !j.f['caught' + i])
      j.move.copy(P(0, -1))
      steady(j, 65)
      assert.equal(j.health, 100)
    }
  },
  '道具碰撞先于模型中心，贴近仍然能操作'() {
    for (const [pos, s, stop] of [
      [sites.board, 0, 0.44],
      [sites.head1, 3, 1.57],
      [sites.tablet, 6, 1.08],
    ] as const) {
      const j = new Journey({ ...fresh(), x: pos.x, d: -pos.z - 3, stage: s, flags: { smith: true } }, () => {})
      j.move.copy(P(0, 1))
      steady(j, 102)
      assert(dist(pos, j.pos) > stop && j.interact?.at === pos)
      j.input('use')
      steady(j, 1)
      assert(j.scene || j.rotating[0] === 1 || j.f.tablet)
    }
  },
  '水院正反向、半途重载、第一段锁定和升桥'() {
    const west = new Journey({ ...fresh(), x: -11, d: 159, stage: 3, flags: {} }, () => {})
    steady(west, 1810)
    assert(west.idleWater)
    west.reverseCrank = true
    west.input('use')
    steady(west, 34)
    assert(!west.idleWater && !west.f.head1 && west.rotating[0] === 3)
    const j = new Journey(west.checkpoint, () => {})
    assert.equal(j.rotating[0], 3)
    j.reverseCrank = true
    j.input('use')
    steady(j, 37)
    assert(j.f.head1 && !j.f.bridge && j.rotating[0] === 2)
    j.pos.copy(P(11, 159))
    steady(j, 2)
    j.input('use')
    assert(j.f.bridge && j.scene?.id === 'water' && j.rotating[1] === 3)
    steady(j, 22)
    j.input('use')
    steady(j, 108)
    assert(j.rise === 1 && j.maxD > 170)
  },
  普通重试重置敌人和治疗() {
    for (let i = 0; i < 10; i++) {
      const g = new Journey(fresh(), () => {}, true)
      assert.equal(g.enemies.length, 1)
      assert.equal(g.meds, 3)
      assert.equal(g.health, 100)
      assert.equal(g.boss?.broken, 0)
      assert.equal(g.ward, 0)
    }
  },
  '药囊、剑势和检查点独立'() {
    const data = {
      ...fresh(),
      flags: { boat: true, bell: true, shade: true, smith: true },
      stage: 5,
      x: 0,
      d: 239,
      power: 2,
    }
    const g = new Journey(data, () => {})
    g.power--
    g.health = 51
    g.input('heal')
    assert.equal(g.meds, 2)
    assert.equal(g.health, 99)
    assert.equal(g.checkpoint.power, 2)
    assert.equal(data.power, 2)
    assert.equal(new Journey(g.checkpoint, () => {}).score, 3)
  },
  街区边界不会跳转到水院() {
    const g = new Journey({ ...fresh(), stage: 3, d: 145, x: 11 }, () => {})
    assert(g.fighting)
    g.pos.z = -147
    g.tick(1 / 60)
    assert.equal(g.maxD, 147)
    assert.equal(g.d, 147)
  },
  '死亡后不能结算伤害、治疗或触发互动'() {
    const { g, target } = empty()
    const e = target('smith')
    g.hurt(150, e, e.pos)
    g.input('heal')
    assert(g.dead)
    assert.equal(g.meds, 2)
    g.deal(e, 100, 99, 'heavy')
    assert.equal(e.life, e.max)
  },
}
for (const [name, fn] of Object.entries(tests)) {
  try {
    fn()
    console.log('OK', name)
  } catch (e) {
    console.error('FAIL', name, (e as Error).message)
    process.exitCode = 1
  }
}
