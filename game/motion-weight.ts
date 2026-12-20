// 任一只脚着地、离地、前摆时都可能收到换挡或转向输入。
// 用同一批入脚时点同时检验速度连续性、承重和脚步声，避免只对齐固定展示路线。
import { strict as assert } from 'node:assert'
import { Between } from './between'
import { fresh, V } from './core'
import { Journey } from './journey'
import { createHero } from './hero'
import { footing } from './footing'

const { abs, min, max, round, hypot, PI, sin, cos } = Math
const clock = 60
const distance = (a: V, b: V) => hypot(a.x - b.x, a.z - b.z)
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length
const cases = [
  ['步行转跑', 1, 2, 0],
  ['跑转步行', 2, 1, 0],
  ['走停', 1, 0, 0],
  ['跑停', 2, 0, 0],
  ['走转', 1, 1, 90],
  ['跑转', 2, 2, 90],
  ['步行斜向折返', 1, 1, 135],
  ['疾跑斜向折返', 2, 2, 135],
  ['步行折返', 1, 1, 180],
  ['疾跑折返', 2, 2, 180],
] as const

async function measure(hz: number, count: number, onlyStops = false) {
  const dt = 1 / hz
  const warm = round(0.65 * hz)
  // 速度变化的采样间隔约为 1/60 秒。30 Hz 的帧间隔较长，按实际用时折算。
  const period = max(1, round(hz / clock))
  const strideTime = period * dt
  const h = await createHero()
  const head = h.root.getObjectByName('Head')!
  const take = () => ({
    count: h.stepCount,
    level: head.getWorldPosition(new V()).y,
    feet: h.feet.map((foot) => {
      const heel = foot.localToWorld(new V(0, -0.105, 0.063))
      const toe = foot.localToWorld(new V(0, -0.105, -0.193))
      const low = min(heel.y, toe.y)
      const ankle = foot.getWorldPosition(new V())
      const knee = foot.parent!.getWorldPosition(new V())
      const hip = foot.parent!.parent!.getWorldPosition(new V())
      const bend = hip.sub(knee).angleTo(knee.sub(ankle))
      return { heel, toe, ankle, low, bend, mid: heel.clone().lerp(toe, 0.5) }
    }),
  })
  for (const [name, incoming, outgoing, turn] of cases) {
    if (onlyStops && outgoing) continue
    const motion: number[] = [],
      slip: number[] = []
    let events = 0,
      closest = Infinity,
      fastest = 0
    for (let sample = 0; sample < count; sample++) {
      const game = new Journey(fresh(), () => {}),
        between = new Between()
      const stride = incoming === 1 ? 1.097 : 1.693
      const change = warm + round(hz * (0.81 + sample / (count * stride)))
      const angle = ((sample % 2 ? -1 : 1) * turn * PI) / 180
      const history: ReturnType<typeof take>[] = []
      let acc = 0,
        kick = 0,
        slide = 0
      for (let frame = 0; frame < change + round(0.6 * hz); frame++) {
        const step = frame - change
        const pace = frame < warm ? 0 : step < 0 ? incoming : outgoing
        const yaw = step < 0 ? 0 : angle
        game.move.set(0, 0, 0)
        if (pace) game.move.set(-sin(yaw), 0, -cos(yaw))
        game.haste = pace === 2
        // 固定判定频率。这里只改变画面提交的间隔，保留与游戏相同的渲染插值。
        acc += dt
        while (acc + 1e-10 >= 1 / clock) {
          between.capture(game)
          game.tick(1 / clock)
          acc -= 1 / clock
        }
        const body = between.player(game, acc * clock)
        h.root.position.copy(body.pos)
        h.root.rotation.y = body.yaw
        h.update({
          time: frame * dt,
          dt,
          t: body.t,
          action: game.action,
          speed: body.speed,
          calm: true,
          sheathed: true,
          snapSheath: frame === 0,
          moveZ: -1,
          turnAhead: body.turnAhead,
          terrain: footing(body.pos.x, -body.pos.z, body.yaw),
        })
        if (step < -2 * period) continue
        const current = take()
        if (step >= 0) {
          const previous = history[history.length - 1]
          const at = hz + ' Hz ' + name + ' 起步时点 ' + sample + ' 第 ' + step + ' 帧'
          assert(abs(current.level - previous.level) * hz < 1.5, '重心升降突变 ' + at)
          const [left, right] = current.feet
          closest = min(closest, left.ankle.distanceTo(right.ankle))
          if (incoming === 1 && outgoing !== 2) assert(min(left.low, right.low) < 0.006, '双脚同时离地 ' + at)
          for (const [j, a] of current.feet.entries()) {
            const b = previous.feet[j]
            fastest = max(fastest, hz * a.mid.distanceTo(b.mid))
            assert((abs(a.bend - b.bend) * 180 * hz) / PI < 1650, '换脚时支撑膝突然伸直 ' + at)
            // 同一只鞋在输入后约 67 毫秒内的相邻速度向量之差。
            if (step < round(hz / 15)) {
              const delta = a.mid
                .clone()
                .add(history[0].feet[j].mid)
                .addScaledVector(history[period].feet[j].mid, -2)
              kick = max(kick, delta.length() / strideTime)
            }
            // 只累计持续承重的鞋。在脚掌滚动时取两端中较静止的一端。
            if (a.low < 0.004 && b.low < 0.004) slide += min(distance(a.toe, b.toe), distance(a.heel, b.heel))
          }
          if (current.count > previous.count) {
            events++
            assert(
              current.feet.some((f, k) => f.low <= 0.005 && previous.feet[k].low > 0.003),
              '步声与落脚错位 ' + at
            )
          }
        }
        history.push(current)
        if (history.length > 2 * period) history.shift()
      }
      slip.push(slide)
      motion.push(kick)
    }
    console.log(
      hz + ' Hz',
      name,
      count,
      '次，平均/最大贴地位移 mm',
      round(1000 * mean(slip)),
      round(1000 * max(...slip)),
      '起始速度变化 m/s',
      mean(motion).toFixed(2),
      '最小踝间距 mm',
      round(1000 * closest),
      '最高脚速 m/s',
      fastest.toFixed(2),
      '落脚',
      events
    )
    assert(events >= count, '缺失落脚事件 ' + name)
    assert(closest > 0.115 && fastest < 14, '换脚时两靴过近或移动突变 ' + name)
    assert(mean(slip) < (turn ? 0.074 : 0.016), '承重脚平均滑移过长 ' + name)
    assert(max(...slip) < (turn ? 0.215 : 0.04), '承重脚滑移过长 ' + name)
    if (!outgoing)
      assert(
        mean(motion) < (incoming === 1 ? 1.95 : 3.3) * (strideTime * clock),
        '松键时摆动脚被直接刹停 ' + name
      )
  }
}
async function check() {
  await measure(60, 24)
  // 另取一组不同的起步时点，覆盖常见刷新率和高刷新率下的急停屈膝。
  for (const hz of [30, 60, 120, 144, 240]) await measure(hz, 31, true)
}
check()
