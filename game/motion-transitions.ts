// 用真实移动输入检查起步、急停、点动、走跑切换和 180° 掉头。
import { strict as assert } from 'node:assert'
import { Between } from './between'
import { Journey } from './journey'
import { fresh, V } from './core'
import { createHero } from './hero'
import { footing } from './footing'
const { max, hypot, min, abs, round } = Math
const m = (n: number) => round(n * 1000)
const paths = {
  walk: [
    [0.55, 0, 0],
    [1.32, 1, 0],
    [0.83, 0, 0],
  ],
  sprint: [
    [0.55, 0, 0],
    [1.32, 1, 1],
    [0.83, 0, 0],
  ],
  tap: [
    [0.55, 0, 0],
    [0.114, 1, 0],
    [0.092, 0, 0],
    [0.17, 1, 0],
    [0.23, 0, 0],
    [0.2, 1, 1],
    [0.28, 0, 0],
    [0.39, 1, 0],
    [0.81, 0, 0],
  ],
  turn: [
    [0.55, 0, 0],
    [1.3, 1, 0],
    [1.31, -1, 0],
    [0.7, 0, 0],
  ],
  plant: [
    [0.55, 0, 0],
    [0.92, 1, 1],
    [0.133, 0, 0],
    [1.27, -1, 0],
    [0.7, 0, 0],
  ],
  shift: [
    [0.55, 0, 0],
    [0.95, 1, 0],
    [1.66, 1, 1],
    [1.2, 1, 0],
    [0.67, 0, 0],
  ],
}
async function check() {
  const h = await createHero()
  const feet = h.feet,
    skull = h.root.getObjectByName('Head')!
  const read = () =>
    feet.map((f) => {
      const toe = f.localToWorld(new V(0, -0.105, -0.193)),
        heel = f.localToWorld(new V(0, -0.105, 0.063))
      return { toe, heel, mid: toe.clone().lerp(heel, 0.5), low: min(toe.y, heel.y) }
    })
  for (const fps of [30, 60, 144]) {
    for (const [name, path] of Object.entries(paths)) {
      const g = new Journey(fresh(), () => {}),
        b = new Between()
      let acc = 0,
        prev = read(),
        time = 0,
        head = 0,
        largest = 0,
        jump = 0,
        slip = 0,
        float = 0,
        when = 0,
        speed = 0
      for (const [span, go, fast] of path) {
        for (let tick = 1; tick <= Math.round(fps * span); tick++) {
          const dt = 1 / fps
          g.haste = !!fast
          g.move.z = -go
          time += dt
          acc += dt
          while (acc + 1e-10 >= 1 / 60) {
            b.capture(g)
            g.tick(1 / 60)
            acc -= 1 / 60
          }
          const a = b.player(g, acc * 60)
          h.root.position.copy(a.pos)
          h.root.rotation.y = a.yaw
          h.update({
            action: g.action,
            dt,
            time,
            speed: a.speed,
            sheathed: true,
            calm: true,
            moveZ: -1,
            t: a.t,
            turnAhead: g.turnAhead,
            terrain: footing(a.pos.x, -a.pos.z, a.yaw),
          })
          const feet = read()
          const crown = skull.getWorldPosition(new V()).y
          if (time > 0.53) {
            jump = max(jump, abs(crown - head))
            const lo = min(...feet.map((x) => x.low))
            float = max(float, lo)
            for (let i = 0; i < 2; i++) {
              const p = prev[i],
                q = feet[i]
              const diff = q.mid.distanceTo(p.mid)
              if (diff > largest) {
                largest = diff
                when = time
                speed = a.speed
              }
              if (time < 1.03)
                for (const tag of ['toe', 'heel'] as const)
                  if (p[tag].y < 0.009 && q[tag].y < 0.009)
                    slip += hypot(q[tag].z - p[tag].z, q[tag].x - p[tag].x) / 2
              assert(Number.isFinite(q.low) && q.low > -0.009, '足底异常 ' + name + ' ' + q.low)
            }
            if (
              process.env.MOTION === name &&
              fps === Number(process.env.RATE || 60) &&
              time < Number(process.env.END || 1.02) &&
              time > Number(process.env.BEGIN || 0.5)
            )
              console.log(
                'sample',
                ...[
                  time,
                  a.speed,
                  crown,
                  a.yaw,
                  g.turnAhead,
                  ...feet.flatMap((f) => [f.mid.z - a.pos.z, f.low, f.mid.z]),
                ].map(m)
              )
          }
          head = crown
          prev = feet
        }
      }
      assert(largest * fps < 14, '脚部移动速度不连续 ' + name)
      assert(jump * fps < 1.65, '头部位置跳变 ' + name)
      if (name === 'walk' || name === 'turn') assert(float < 0.006, '掉头或步行时悬空 ' + name)
      assert(slip < (name === 'tap' ? 0.135 : 0.116), '起步滑移 ' + name)
      console.log(
        name,
        fps,
        'max mm/step',
        m(largest),
        'at',
        m(when),
        m(speed),
        'head',
        m(jump),
        'flight',
        m(float),
        'startup slip',
        m(slip)
      )
    }
  }
}
check()
