// 动作与碰撞单独采样，检查渲染有无重复帧、误差积累或逆写存档。
import { strict as assert } from 'node:assert'
import { Between } from './between'
import { Journey } from './journey'
import { fresh, Enemy, V } from './core'
import { createHero } from './hero'
import { footing } from './footing'
import { modelData } from './resources'
import source from './hero.glb'
import { pack } from './pack-model.cjs'
const { max, abs, round } = Math
const dt = 1 / 60
for (const fps of [30, 47, 60, 75, 90, 100, 120, 144, 165, 240]) {
  const g = new Journey(fresh(), () => {}),
    between = new Between()
  const start = g.pos.z
  g.move.z = -1
  let acc = 0,
    pos = 0,
    last = 0,
    error = 0,
    count = 0
  for (let n = 0; n < fps * 3; n++) {
    acc += 1 / fps
    while (acc + 1e-10 >= dt) {
      between.capture(g)
      g.tick(dt)
      acc -= dt
      count++
    }
    const before = g.pos.z
    pos = between.player(g, acc / dt).pos.z
    if (n > fps) error = max(error, abs((last - pos) * fps - 1.62))
    last = pos
    assert.equal(before, g.pos.z)
  }
  assert(error < 0.0001 && count === 180)
  console.log(
    'OK',
    fps,
    'Hz',
    count,
    'ticks, distance',
    (start - g.pos.z).toFixed(3),
    'm, position error',
    error.toFixed(6)
  )
}
{
  const g = new Journey(fresh(), () => {}),
    b = new Between()
  const e = new Enemy('lion', 0, 20, 1)
  g.enemies.push(e)
  g.yaw = 3.1
  b.capture(g)
  g.yaw = -3.1
  g.pos.x = 0.12
  e.pos.z += 0.1
  e.timer = 0.08
  assert(abs(b.player(g, 0.5).yaw - Math.PI) < 1e-6)
  assert(abs(b.opponent(e).pos.z + 19.95) < 1e-6)
  assert.equal(b.opponent(e).timer, 0.04)
  assert.equal(e.timer, 0.08)
  const aim = b.player(g, 0.24)
  assert.equal(aim.pos.x, 0.12 * 0.24)
  g.freeze = 0.1
  assert.equal(b.player(g, 0.5), g)
  assert.equal(b.opponent(e), e)
  g.freeze = 0
  g.pos.z = -290
  assert.equal(b.player(g, 0.7), g)
  assert.equal(b.player(new Journey(fresh(), () => {}), 0.2).speed, 0)
}
async function sample() {
  assert(typeof source !== 'string')
  const packed = pack(Buffer.from(source)),
    copy = await modelData(packed)
  assert(Buffer.from(source).equals(Buffer.from(copy)))
  console.log('PASS GLB', source.length, packed.length, 'decoded bytes identical')
  const h = await createHero()
  const marker = (s: string) => h.root.getObjectByName(s)!
  const shoe = (s: string) => {
    const f = marker('Foot' + s)
    const toe = f.localToWorld(new V(0, -0.105, -0.193))
    const heel = f.localToWorld(new V(0, -0.105, 0.063))
    return { toe, heel, low: Math.min(heel.y, toe.y), mid: toe.clone().lerp(heel, 0.5) }
  }
  for (const sprint of [false, true]) {
    const slides: number[] = [],
      corrections: number[] = [],
      jumps: number[] = [],
      dips: number[] = []
    for (let phase = 0; phase < 32; phase++) {
      const g = new Journey(fresh(), () => {}),
        b = new Between()
      g.haste = sprint
      const last = new Map<string, ReturnType<typeof shoe>>()
      let maxCatch = 0,
        slip = 0,
        rise = 0,
        prevHead = 0,
        dip = 0
      for (let i = -89; i < phase + 36; i++) {
        g.move.z = i >= -69 && i < phase ? -1 : 0
        b.capture(g)
        g.tick(dt)
        const body = b.player(g, 0.97)
        h.root.position.copy(body.pos)
        h.root.rotation.y = body.yaw
        h.update({
          speed: body.speed,
          dt,
          time: g.time,
          t: g.t,
          action: g.action,
          sheathed: true,
          calm: true,
          moveZ: -1,
          terrain: footing(g.pos.x, g.d, g.yaw),
        })
        if (i < phase - 1) continue
        const soles = ['R', 'L'].map(shoe)
        const head = marker('Head').getWorldPosition(new V()).y
        if (prevHead) dip = max(dip, abs(head - prevHead))
        if (process.env.STEPS && Number(process.env.STEPS) === phase && sprint)
          console.log(
            'step',
            i - phase,
            ...[body.speed, head, ...soles.flatMap((f) => [f.mid.z - g.pos.z, f.low])].map((d) => round(d * 1000))
          )
        prevHead = head
        rise = max(rise, Math.min(...soles.map((v) => v.low)))
        for (const [j, key] of ['R', 'L'].entries()) {
          const a = soles[j],
            p = last.get(key)
          last.set(key, a)
          if (!p) continue
          maxCatch = max(maxCatch, p.mid.distanceTo(a.mid))
          for (const edge of ['toe', 'heel'] as const)
            if (a[edge].y < 0.01 && p[edge].y < 0.01) {
              slip += Math.hypot(a[edge].x - p[edge].x, a[edge].z - p[edge].z) / 2
            }
          assert(Number.isFinite(a.low) && a.low > -0.008)
        }
      }
      slides.push(slip)
      corrections.push(maxCatch)
      jumps.push(rise)
      dips.push(dip)
      if (process.env.STEPS) console.log(phase, ...[slip, maxCatch, rise, dip].map((v) => round(v * 1000)))
    }
    assert(max(...dips) < 0.021, '急停时头部突跳')
    assert(max(...slides) < 0.029, '急停脚掌在地面滑移过大')
    if (!sprint) assert(max(...jumps) < 0.004, '走停时两只脚同时离地')
    const mm = (a: number[]) =>
      [round((a.reduce((s, n) => s + n, 0) * 1000) / a.length), round(max(...a) * 1000)].join('/')
    console.log(
      'stop',
      sprint ? 'sprint' : 'walk',
      'mean/max mm',
      'sole loss',
      mm(slides),
      'Δfoot',
      mm(corrections),
      'air',
      mm(jumps),
      'head Δ',
      mm(dips)
    )
  }
}
sample()
