import type { Quaternion, Vector2 } from 'three'
import { qr, v } from './poses'

const { sin, cos, atan2, abs, min, max, exp, sqrt, PI } = Math
const both = (n: number, limit = 1) => min(limit, max(-limit, n))

// 欠阻尼弹簧的解析解。固定目标下，30 帧和 120 帧的响应相同，暂停时不消耗时间。
class Spring {
  value = 0
  velocity = 0
  constructor(
    private frequency: number,
    private damping: number
  ) {}
  sample(goal: number, dt: number, snap: boolean) {
    if (snap) {
      this.velocity = 0
      this.value = goal
    } else if (dt > 0) {
      const w = this.frequency
      const a = w * this.damping
      const b = sqrt(w * w - a * a)
      const decay = exp(-a * dt)
      const ratio = sin(b * dt) / b
      const c = cos(b * dt)
      const x = this.value - goal
      const v = this.velocity
      this.value = goal + decay * (x * c + (v + a * x) * ratio)
      this.velocity = decay * (v * c - (a * v + x * w * w) * ratio)
    }
    return this.value
  }
}

const chains = [
  { name: 'Tail', side: 0, drag: [6.4, 15.3, 8.7, 1.7], blast: [11, 42, 22, 8], w: [33, 26, 19, 14] },
  { name: 'RibbonA', side: -1, drag: [17.1, 19, 10.5, 4.1], blast: [34, 24, 19, 7], w: [28, 22, 17, 12.4] },
  { name: 'RibbonB', side: 1, drag: [13, 16, 12.5, 5], blast: [38, 19, 12, 9], w: [32, 24, 16, 13.2] },
]
interface Motion {
  time: number
  dt: number
  yaw: number
  head: Quaternion
  elevation: number
  effort: number
  wind: number
  lead: number
  turned: number
  calm: boolean
  slump: number
  attack: boolean
}

type Place = (name: string, rotation: Quaternion) => void
export class HeadMotion {
  private time = -1
  private yaw = 0
  private height = 0
  private forward = v()
  private speed = new Spring(19, 0.85)
  private spin = new Spring(26, 0.74)
  private vertical = new Spring(33, 0.7)
  private resolve = new Spring(20, 0.91)
  private bell = new Spring(24, 0.47)
  private eyes = new Spring(36, 0.86)
  private wave = 0
  private hair = chains.map(({ name, w, side }) =>
    w.map((rate, i) => ({
      name: name + i,
      up: new Spring(rate, side ? 0.61 : 0.68),
      lag: new Spring(rate * 0.94, 0.7),
      flare: new Spring(rate * 0.88, side ? 0.57 : 0.67),
    }))
  )
  private temples = [new Spring(21, 0.68), new Spring(24, 0.63)]

  animate(input: Motion, look: Vector2, place: Place) {
    const { time, dt, head, yaw, elevation, effort, wind, lead, turned, calm, slump, attack } = input
    const f = this.forward.set(0, 0, -1).applyQuaternion(head)
    const worldYaw = yaw + atan2(-f.x, -f.z)
    const delta = worldYaw - this.yaw
    const dy = elevation - this.height
    // 传送、切镜或重看剧情时，前一个镜头的加速度不应作用在新场景。
    const snap =
      this.time < 0 ||
      time < this.time - 0.001 ||
      time - this.time > 0.31 ||
      abs(dy) > 0.42 ||
      (abs(atan2(sin(delta), cos(delta))) > 1.65 && dt < 0.045)
    const turns = dt > 0 ? both(atan2(sin(delta), cos(delta)) / (dt * 7.3)) : 0
    const rise = dt > 0 ? both(dy / (dt * 0.66)) : 0
    if (dt > 0 || snap) {
      this.time = time
      this.yaw = worldYaw
      this.height = elevation
    }
    const spin = this.spin.sample(snap ? 0 : turns, dt, snap)
    const lift = this.vertical.sample(snap ? 0 : rise, dt, snap)
    const pace = this.speed.sample(effort, dt, snap)
    // 只积累相位。直接用场景时间乘瞬时跑速会在松开 Shift 时把发梢甩到另一侧。
    if (snap) this.wave = time * 2.79
    else this.wave = (this.wave + dt * (2.79 + pace * 4.61)) % (PI * 2)
    const pressure = both(this.speed.velocity * 0.28)
    for (let j = 0; j < chains.length; j++) {
      const { side, drag, blast } = chains[j]
      const cloth = side !== 0
      const flutter = cloth ? 1.41 : 0.76
      for (let i = 0; i < 4; i++) {
        const joint = this.hair[j][i]
        const w = this.wave - 0.81 * i + side * 0.72
        const gust = sin(time * 1.85 - i * 0.64 + side) + 0.49 * sin(time * 3.66 - i * 0.91 + side * 1.1)
        const push = wind * (blast[i] + (3 + 2 * i) * gust)
        const height = [-0.85, -5.1, -3.65, 2.03][i] * lift + [1.9, 4.3, 2.3, -1.1][i] * pressure
        const sway = flutter * ((1.1 + pace * 2.3) * sin(w) + (0.88 + pace) * gust)
        const up = joint.up.sample(
          drag[i] * pace + push + height + sway - slump * 0.205 + (cloth ? 2.2 : 0),
          dt,
          snap
        )
        // 头先转向，发尾因惯性留在外侧。根部和梢部的回摆时机分别计算。
        const delayed = -spin * [19, 7.2, 3.9, 1.6][i] - (lead * 2.1 + turned * 0.023)
        const lag = joint.lag.sample(delayed + 0.93 * gust + side * (0.93 + 2.04 * cos(w)), dt, snap)
        const windage = cloth
          ? [4.18, 2.76, -1.18, 0.61][i] * (0.68 + 0.51 * sin(time * 1.71 - 0.997 * i))
          : 0
        const splay = side * (1.1 + 1.53 * gust + pace * 1.3) + 1.96 * flutter * cos(w - 0.2) + windage
        const roll = joint.flare.sample(
          splay - spin * [1.5, 6.2, 4.4, 3.4][i] * (cloth ? 1.3 : 1) + pace * 1.4 * sin(w * 2 + side),
          dt,
          snap
        )
        place(joint.name, qr(up, lag, roll))
      }
    }
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1
      const breeze = this.temples[i].sample(
        2 * sin(this.wave + 0.6 * side) + 1.2 * cos(3.71 * time + side) - 7.2 * spin,
        dt,
        snap
      )
      // 仅发梢权重参与。沿脸旁向外抬起，转头时不会扫过角膜。
      const out = max(-1.3, side * breeze + pace * 3.6 + wind * 6)
      place(i ? 'TempleR' : 'TempleL', qr(2.1 * pace - 0.93 * lift + wind * 12, -0.27 * breeze, side * out))
    }
    const sway = this.bell.sample(-8.7 * spin + 4.7 * lift + 3.6 * sin(this.wave) + 0.35 * pressure, dt, snap)
    place('Chime', qr(10.1 * pace + wind * 24 + sway, -0.39 * sway, 5.1 + 1.14 * sway + 2.9 * pace))
    const intent = this.resolve.sample(attack ? 0.92 : calm ? 0.025 : 0.59, dt, snap)
    const sideLook = this.eyes.sample(both(lead * 0.93 + spin * 0.33 - turned * 0.0034), dt, snap)
    const survey = calm && !attack ? 1 : 0.25
    const glance = sin(0.96 * time + 0.22) * 0.91 + sin(2.21 * time + 0.53) * 0.39
    look.set(8.2 * sideLook + survey * glance, 2.3 + survey * sin(1.42 * time) * 0.61 - 1.78 * intent)
    return min(1, max(0, intent))
  }
}
