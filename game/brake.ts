import { V, clamp, delta } from './core'
import { v, qr } from './poses'
const { abs, sin, cos, hypot, max, min, PI } = Math
const rad = PI / 180
const up = v(0, 1, 0)
const mix = (a: number, b: number, u: number) => a + (b - a) * u
const smooth = (u: number) => {
  u = clamp(u)
  return u * u * (3 - 2 * u)
}
const height = (angle: number) =>
  0.105 * cos(angle * rad) + max(-0.193 * sin(angle * rad), 0.063 * sin(angle * rad))
const looseAt = (lift: number) => smooth((lift - 0.002) / 0.009)
const shoe = () => ({
  heel: v(),
  pitch: 0,
  yaw: 0,
  lift: 0,
  pivot: 0.063,
  duration: 0.2,
  flat: 0,
  pace: 0,
  rise: 0,
  roll: 0,
  catchTime: 0,
  reach: 0,
})
// 保留截入帧的速度。曲线终点位置和速度均为零，便于接上落脚或站定。
const coast = (t: number, span: number) => span * t * (1 - t) ** 2
type Shoe = ReturnType<typeof shoe>

// 行走急停时，先让承重脚绕触地端滚动，再把摆动脚落在新的重心旁。
// 两脚分开结束摆动，收步随时能被新指令打断，位移和朝向始终由战斗层决定。
export class Brake {
  private root = v()
  private heading = 0
  private previous = 0
  private ready = false
  private legs = [shoe(), shoe()]
  private since = 0
  private support = 1
  private base = v()
  private angle = 0
  private sprint = 0
  private blend = 0
  private releasing = false
  nextStep: number | undefined
  private get landingTime() {
    return this.legs[0].duration + this.legs[1].duration
  }
  get planted() {
    // 在双脚落稳的第一帧把支点交还给常规步态。此时身体尚在回正，
    // 直接切换到待机足位会把两只鞋同时拉回数毫米。
    return this.active && !this.releasing && this.since < this.landingTime
  }
  private pelvis = 0.92
  private lastHeight = 0.92
  private dropSpeed = 0
  private dt = 0
  private motion = 0
  private incoming = false
  active = false
  offset = 0
  brace = 0
  private distance(a: Shoe, j: number, dz: number) {
    const z = a.heel.z + dz
    return hypot(a.heel.x - j * 0.129, z + j * 0.059)
  }
  private begin() {
    this.active = true
    this.since = 0
    this.blend = 1
    this.releasing = false
    this.sprint = clamp((this.previous - 1.66) / 3.45)
    this.base.copy(this.root)
    this.angle = this.heading
    this.pelvis = this.lastHeight
    const dz = this.previous ** 2 / (this.sprint > 0.2 ? 76 : 36)
    // 优先低而靠前的一侧。疾跑的腾空段先落前脚，再让后脚跨到身下。
    const cost = (s: Shoe) => {
      const reach = this.sprint * clamp(s.lift / 0.086) * 0.51
      const rear = s.heel.z + dz - reach
      return (
        (this.sprint < 0.18 && s.lift > 0.002 ? 2 : 0) +
        4.2 * s.lift +
        max(0, rear - 0.18) * (1.53 + 5.03 * this.sprint) +
        this.sprint * max(0, rear - 0.49) * 10 +
        0.17 * abs(rear)
      )
    }
    this.support = cost(this.legs[0]) < cost(this.legs[1]) ? 1 : -1
    for (const j of [1, -1]) {
      const a = this.legs[+(j < 0)]
      // 用上一帧的切向速度估算腾空脚还会前探多少。脚已踩住地面时不改变落点。
      const loose = looseAt(a.lift) * this.sprint
      const extent = max(0, a.heel.z + dz - 0.21)
      const horizon = 0.093 + 0.051 * clamp(a.lift / 0.21) + 0.015 * clamp(extent / 0.51)
      a.catchTime = a.rise < -0.01 ? clamp((1.91 * a.lift) / -a.rise, 0.017, horizon) : horizon
      a.reach = loose * max(extent, min(a.heel.z + dz + 0.163, -a.pace * min(0.058, a.catchTime * 0.52)))
      // 落在重心后侧的脚要留出抬跟余量，否则伸膝到极限后收腿会突然弹起。
      const rear = a.heel.z + dz - a.reach
      a.flat = a.pitch < 0 && rear > 0.19 ? min(a.pitch, -31) : -28 * smooth((rear - 0.194) / 0.166)
      a.duration = 0.133 + 0.11 * clamp(this.distance(a, j, dz) / 0.52) + 0.026 * this.sprint
    }
  }
  update(pos: V, yaw: number, speed: number, dt: number, enabled: boolean, turning: boolean) {
    this.nextStep = undefined
    const decel = (this.previous - speed) / max(0.0001, dt)
    const can = enabled && this.root.distanceToSquared(pos) < 0.22
    const bending = abs(delta(yaw, this.heading)) > 0.14
    const side = (pos.x - this.root.x) * cos(yaw) - (pos.z - this.root.z) * sin(yaw)
    const glancing = speed > 0.38 && abs(side) > dt * 0.073
    this.dt = dt
    this.motion = (pos.x - this.root.x) * sin(yaw) + (pos.z - this.root.z) * cos(yaw)
    this.incoming = this.ready && !this.active && can && dt > 0
    if (!can) {
      this.active = false
      this.blend = 0
    }
    if (!this.active && can && !bending && !glancing && this.ready && this.previous > 0.64 && decel > 12.3) {
      this.begin()
    }
    if (this.active) {
      // 斜撞墙面也会突然降速。如果沿墙继续移动，就让支撑脚及时迈出，不能把人钉在碰撞点。
      const gliding = this.since > 0 && speed > 0.63 && (glancing || decel < 2.1)
      const redirect = abs(delta(this.angle, yaw)) > 0.14 || bending
      if (!this.releasing && (gliding || speed > this.previous + 0.01 || redirect)) {
        const pivot = this.bearing(this.support) ? this.support : -this.support
        if (this.since > 0.08 && speed < 1.32 && !redirect && !turning)
          this.nextStep = pivot > 0 ? 0.269 : 0.769
        this.releasing = true
      }
      if (this.releasing) this.blend = max(0, this.blend - dt * 8.25)
      this.since += dt
      if (this.since > this.landingTime + max(0.025, dt) || this.blend <= 0) this.active = false
    }
    const brace = this.active
      ? this.blend *
        smooth(this.since / (0.109 + 0.036 * this.sprint)) *
        (1 - smooth((this.since - 0.15) / (0.144 + 0.092 * this.sprint)))
      : 0
    this.brace = brace * (0.33 + 0.67 * this.sprint)
    // 收步被转身打断时，支撑腿的侧向负重需要几帧才能卸完。
    const offset = brace * this.support * 0.019
    this.offset = turning ? this.offset + clamp(offset - this.offset, -0.32 * dt, 0.32 * dt) : offset
    this.previous = speed
    this.heading = yaw
    this.root.copy(pos)
    this.ready = enabled
  }
  body(level: number) {
    if (this.active) {
      // 先延续起落方向，承重膝压低时缓慢卸力，再从髋部站起。
      const load = 0.122 + this.sprint * 0.035
      const t = clamp(this.since / load)
      const press = min(this.pelvis - 0.009, 0.887 - 0.046 * this.sprint)
      const bend = mix(this.pelvis, press, smooth(t)) + this.dropSpeed * coast(t, load)
      const stand = smooth((this.since - load) / (0.167 + this.sprint * 0.085))
      this.lastHeight = mix(level, mix(bend, level, stand), this.blend)
    } else {
      this.dropSpeed = this.incoming ? clamp((level - this.lastHeight) / this.dt, -0.79, 0.77) : 0
      this.lastHeight = level
    }
    return this.lastHeight
  }
  bearing(j: number) {
    return this.active && j === this.support && this.since <= this.legs[+(j > 0)].duration
  }
  place(j: number, goal: V, pitch: number, yaw: number) {
    const a = this.legs[+(j < 0)]
    if (!this.active) {
      if (this.ready) {
        const rise = max(0, goal.y - height(pitch))
        a.pace = this.incoming ? clamp((goal.z - a.heel.z + this.motion) / this.dt, -11, 1.8) : 0
        a.rise = this.incoming ? clamp((rise - a.lift) / this.dt, -2.7, 2.7) : 0
        a.roll = this.incoming ? clamp((pitch - a.pitch) / this.dt, -690, 690) : 0
        a.heel.copy(goal)
        a.pitch = pitch
        a.yaw = yaw
        a.lift = rise
        a.pivot = pitch < 0 ? -0.193 : 0.063
      }
      return { pitch, yaw }
    }
    const held = j === this.support,
      delay = held ? this.legs[+(j > 0)].duration : 0
    const ratio = clamp((this.since - delay) / a.duration),
      w = smooth(ratio)
    const catchT = clamp(this.since / a.catchTime)
    const roll = smooth(catchT)
    const rotate = clamp(delta(this.heading, this.angle), -0.69, 0.69)
    const local = a.heel
      .clone()
      .applyAxisAngle(up, rotate)
      .add(this.base.clone().sub(this.root).applyAxisAngle(up, -this.heading))
    // 连续滚动脚踝，锁住着地点。先落前掌的脚直到后腿赶上前保留抬跟。
    // 急停开始时若仍在腾空，前脚还能向前探一小步，落地后锁点。
    const loose = looseAt(a.lift)
    const carry = coast(catchT, a.catchTime) * loose
    if (held) local.z += -a.reach * roll + a.pace * carry
    else local.z += a.pace * loose * this.since * (1 - ratio)
    const release = smooth((a.heel.z - 0.21) / 0.205) * smooth(-a.pitch / 17) * (1 - loose) * this.sprint
    const turnDown = coast(clamp(this.since / 0.144), 0.144)
    const bend = held
      ? mix(a.pitch, a.flat, smooth(this.since / 0.108)) + a.roll * carry
      : a.pitch + a.roll * carry + min(a.roll, -570) * release * turnDown
    const footYaw = a.yaw + rotate / rad
    if (held || release > 0) {
      const sole = v(0, -0.105, a.pivot)
      const arc = sole
        .clone()
        .applyQuaternion(qr(-a.pitch, footYaw))
        .sub(sole.applyQuaternion(qr(-bend, footYaw)))
      if (held && a.pitch >= 0 && bend < 0) {
        // 从脚跟滚到前掌，以鞋底放平那一刻的前掌为新支点。
        const toToe = v(0, 0, -0.256)
        arc.add(toToe.clone().applyQuaternion(qr(0, footYaw))).sub(toToe.applyQuaternion(qr(-bend, footYaw)))
      }
      local.addScaledVector(arc, held ? 1 : release)
    }
    // 原始参考点可能还在半步之外，先补完落脚再约束实际脚踝。否则疾跑急停中改向会把探步位移扣两遍。
    if (this.releasing) {
      const free = smooth(1 - this.blend)
      local.x = mix(local.x, j * clamp(j * local.x, 0.034, 0.287), free)
      local.z = mix(local.z, clamp(local.z, -0.39, 0.47), free)
    }
    const turn = mix(footYaw, -j * 7.65, w)
    const len = hypot(local.x - j * 0.129, local.z + j * 0.059)
    const arc = sin(PI * ratio) ** 1.16
    const angle = bend * (1 - w) - arc * 7 * clamp(len / 0.26)
    const momentum = held
      ? a.rise * carry
      : clamp(a.rise, (-a.lift * 2.8) / a.duration, 2.5) * coast(ratio, a.duration)
    const raise = max(
      0,
      arc * (0.019 + 0.044 * clamp(len / 0.32) + 0.019 * this.sprint) +
        (held ? a.lift * (1 - roll) : a.lift * (1 - w)) +
        momentum
    )
    const rise = max(0, goal.y - height(pitch))
    goal.x = mix(goal.x, mix(local.x, j * 0.129, w), this.blend)
    if (this.releasing) goal.x = j * max(0.031, j * goal.x)
    goal.z = mix(goal.z, mix(local.z, -j * 0.059, w), this.blend)
    const incline = mix(pitch, angle, this.blend)
    goal.y = height(incline) + mix(rise, raise, this.blend)
    return { pitch: incline, yaw: mix(yaw, turn, this.blend) }
  }
}
