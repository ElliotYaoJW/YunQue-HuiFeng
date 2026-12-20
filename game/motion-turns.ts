// 在真实判定和渲染插值之后量骨骼，避免只测一条步态曲线而看不到两段动作交接的跳帧。
import { strict as assert } from 'node:assert'
import { Between } from './between'
import { Journey } from './journey'
import { delta, fresh } from './core'
import { createHero } from './hero'
import { footing } from './footing'
import { q, v } from './poses'

const { abs, atan2, cos, max, min, PI, round, sign, sin } = Math
const rad = PI / 180
// 前段时长、前段速度档、松键时长、后段速度档、方向。两侧分别从不同支撑脚开始。
const cases = [
  [1.1, 1, 0, 1, 90],
  [1.33, 1, 0, 1, -90],
  [1.14, 1, 0, 1, 180],
  [1.33, 1, 0, 1, -180],
  [1.3, 2, 0, 2, 90],
  [1.048, 2, 0, 2, -90],
  [1.3, 2, 0, 2, 180],
  [1.048, 2, 0, 2, -180],
  [0.92, 2, 0.133, 1, 180],
  [0.92, 2, 0.133, 1, -180],
  [0.814, 2, 0.066, 1, 90],
  [1.109, 2, 0.066, 1, -135],
  [0.74, 2, 0.133, 1, 90],
  [1.258, 2, 0, 2, 45],
  [1.258, 2, 0, 2, -45],
  [0, 0, 0, 1, 180],
  [0, 0, 0, 2, -180],
]
const routes = cases.map(([runup, before, pause, pace, angle]) => ({
  path: [
    [0.7, 0, 0],
    [runup, before, 0],
    [pause, 0, 0],
    [0.63, pace, angle],
    [0.38, 0, 0],
  ],
  walk: pace === 1 && !pause,
  angle,
}))
// 连续反向会让平移速度接近零。此时仍应完成换脚，不能突然重置为站立起步。
routes.push(
  {
    path: [
      [0.95, 0, 0],
      [0.51, 1, 0],
      [0.153, 1, 135],
      [0.128, 1, -45],
      [0.19, 1, -120],
      [0.25, 1, 0],
      [0.15, 1, 90],
      [0.121, 1, 180],
      [0.165, 1, -45],
      [0.68, 0, 0],
    ],
    walk: true,
    angle: 0,
  },
  {
    path: [
      [0.94, 0, 0],
      [0.937, 2, 0],
      [0.266, 2, 180],
      [0.14, 2, 0],
      [0.16, 2, 180],
      [0.23, 2, 0],
      [0.122, 2, 90],
      [0.157, 2, 180],
      [0.25, 2, 90],
      [0.68, 0, 0],
    ],
    walk: false,
    angle: 0,
  }
)

async function check() {
  const h = await createHero()
  const bone = (name: string) => h.root.getObjectByName(name)!
  const skull = bone('Head'),
    shoulders = bone('Chest'),
    hips = bone('Pelvis')
  const hands = ['R', 'L'].map((s) => bone('Hand' + s))
  // 观物阁从蓄力直接切到归鞘待机。左腕必须和右腕一同松开，站定再冲刺也不能反抓剑柄。
  for (const hz of [30, 60, 120, 144]) {
    const dt = 1 / hz
    for (let i = 0; i < round(0.6 * hz); i++)
      h.update({ action: 'charge', speed: 0, time: i * dt, t: 0.62, dt, snapSheath: true })
    const last = hands.map((hand) => hand.quaternion.clone())
    let peak = 0
    for (let i = 0; i < round(1.9 * hz); i++) {
      const time = i * dt
      const speed = min(5.28, max(0, time - 0.5) * 18, max(0, 1.51 - time) * 38)
      h.root.position.z -= speed * dt
      h.update({
        action: speed ? 'run' : 'idle',
        t: 0,
        time,
        dt,
        speed,
        moveZ: -1,
        calm: true,
        sheathed: true,
        snapSheath: i === 0,
      })
      hands.forEach((hand, k) => {
        // 第一帧切换道具显示状态。从归鞘后的第一个姿势开始比较相邻帧。
        if (i) peak = max(peak, (hand.quaternion.angleTo(last[k]) * hz) / rad)
        last[k].copy(hand.quaternion)
      })
    }
    assert(peak < 240, '归鞘再起跑时手腕旋转突变 ' + hz + ' Hz ' + peak)
    console.log(hz, 'Hz 归鞘再起跑，腕部最大角速度', round(peak), '°/s')
    h.root.position.set(0, 0, 0)
  }
  const yaw = (b: typeof skull) => {
    const d = v(0, 0, -1).applyQuaternion(b.getWorldQuaternion(q()))
    return atan2(-d.x, -d.z)
  }
  const read = () => ({
    head: yaw(skull),
    height: skull.getWorldPosition(v()).y,
    balance: h.root.worldToLocal(hips.getWorldPosition(v())).x,
    wrists: hands.map((hand) => h.root.worldToLocal(hand.getWorldPosition(v()))),
    rotations: hands.map((hand) => hand.quaternion.clone()),
    soles: h.feet.map((foot) => {
      const toe = foot.localToWorld(v(0, -0.105, -0.193)),
        heel = foot.localToWorld(v(0, -0.105, 0.063))
      const low = min(toe.y, heel.y)
      return { low, mid: toe.lerp(heel, 0.5) }
    }),
  })
  for (const fps of [30, 60, 144]) {
    const dt = 1 / fps
    let peakHead = 0,
      peakWrist = 0,
      peakFoot = 0
    for (const { path, walk, angle } of routes) {
      const g = new Journey(fresh(), () => {}),
        b = new Between()
      let time = 0,
        acc = 0,
        prev = read(),
        headLead = 0,
        chestLead = 0
      const swing: number[][] = [[], []]
      const [runup, before] = path[1]
      for (const [section, [span, go, heading]] of path.entries()) {
        g.haste = go === 2
        g.move.set(go ? -sin(heading * rad) : 0, 0, go ? -cos(heading * rad) : 0)
        for (let i = 0; i < round(span * fps); i++) {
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
            t: a.t,
            dt,
            time,
            speed: a.speed,
            moveZ: -1,
            calm: true,
            sheathed: true,
            turnAhead: a.turnAhead,
            terrain: footing(a.pos.x, -a.pos.z, a.yaw),
          })
          const frame = read()
          if (section === 1 && i * dt > 0.25) frame.wrists.forEach((p, k) => swing[k].push(p.z))
          if (section >= 2) {
            const at = fps + ' Hz ' + heading + '° ' + round(time * 1000) + ' ms'
            const floor = min(...frame.soles.map((f) => f.low))
            assert(floor > -0.009, '鞋底入地 ' + at)
            if (walk) assert(floor < 0.006, '步行换脚悬空 ' + at)
            const spin = (abs(delta(prev.head, frame.head)) * fps) / rad
            peakHead = max(peakHead, spin)
            assert(spin < 880 && abs(frame.height - prev.height) * fps < 1.65, '头部转向或高度突变 ' + at)
            assert(abs(frame.balance - prev.balance) * fps < 1.48, '换脚时髋部横移突变 ' + at)
            for (let k = 0; k < 2; k++) {
              const hand = frame.wrists[k].distanceTo(prev.wrists[k]) * fps
              const wrist = (frame.rotations[k].angleTo(prev.rotations[k]) * fps) / rad
              const foot = frame.soles[k].mid.distanceTo(prev.soles[k].mid) * fps
              peakWrist = max(peakWrist, hand)
              peakFoot = max(peakFoot, foot)
              assert(hand < 8.2 && foot < 14, '摆臂或换脚不连续 ' + at + ' ' + hand + ' / ' + foot)
              assert(wrist < 360, '手腕旋转突变 ' + at + ' ' + wrist)
            }
            if (angle && section === 3 && i * dt < 0.185) {
              const waist = yaw(hips)
              headLead = max(headLead, delta(waist, frame.head) * sign(angle))
              chestLead = max(chestLead, delta(waist, yaw(shoulders)) * sign(angle))
            }
            if (angle && section === 3 && i * dt > 0.38)
              assert(abs(delta(a.yaw, angle * rad)) < 6 * rad, '转向后未及时回正 ' + at)
          }
          prev = frame
        }
      }
      if (abs(angle) >= 90)
        assert(headLead > 18 * rad && chestLead > 4 * rad, '头、肩应先于胯部转向 ' + angle + '°')
      if (runup > 1)
        for (const arm of swing)
          assert(max(...arm) - min(...arm) > (before === 2 ? 0.42 : 0.39), '手臂摆幅过小 ' + before)
    }
    console.log(
      fps,
      'Hz',
      routes.length,
      '条路线',
      '头部 °/s',
      round(peakHead),
      '腕、足 m/s',
      peakWrist.toFixed(2),
      peakFoot.toFixed(2)
    )
  }
}
check()
