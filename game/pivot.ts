import { V, clamp, delta } from './core'
import { v } from './poses'
const { sin, cos, max, abs, PI } = Math
const rad = PI / 180
const up = v(0, 1, 0)
const smooth = (t: number) => {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const sole = (p: number) => 0.105 * cos(p * rad) + max(0.063 * sin(p * rad), -0.193 * sin(p * rad))
const pose = () => ({ at: v(), velocity: v(), pitch: 0, yaw: 0, lift: 0 })
const leg = () => ({ current: pose(), start: pose(), airborne: false })

// 急转时选择腾空或靠后的一条腿先迈，另一脚绕着地点拧身。
// 跑动中轻转弯时只改变前脚落点并配合肩髋倾斜，保留完整的步态周期。
export class Pivot {
  private legs = [leg(), leg()]
  private first = 1
  private ready = false
  private armed = true
  private root = v()
  private yaw = 0
  private time = 0
  private direction = 1
  private phase = 0
  private arc = 0
  private duration = 0.161
  private span = 0.195
  private openingSpeed = 0
  private loadHeight = 0.921
  private crossing = 0
  private quickStep = 0
  private run = 0
  private drift = v()
  private pose = 0.26
  private lag = false
  private dt = 0
  private curve = 1
  chest = 0
  private ahead = 0
  private spin = 0
  private height = 0.921
  active = false
  private entered = false
  private landed = false
  turning = false
  sink = 0
  shift = 0
  private take(i: number) {
    const { start, current } = this.legs[i]
    start.at.copy(current.at)
    start.velocity.copy(current.velocity)
    start.pitch = current.pitch
    start.yaw = current.yaw
    start.lift = current.lift
  }
  private begin(turn: number, phase: number) {
    this.armed = false
    this.active = true
    this.entered = true
    this.time = this.spin = 0
    this.direction = Math.sign(turn)
    const r = this.legs[0].current,
      l = this.legs[1].current
    const raised = r.lift - l.lift
    const back = r.at.z - l.at.z
    this.first =
      abs(raised) > 0.0025 ? Math.sign(raised) : abs(back) > 0.16 ? Math.sign(back) : -this.direction
    if (r.lift > 0.015 && l.lift > 0.015 && abs(back) > 0.2) this.first = Math.sign(back)
    if (max(l.lift, r.lift) < 0.003 && abs(back) > 0.35 && back * this.direction > 0) {
      this.first = -this.direction
    }
    this.take(0)
    this.take(1)
    this.phase = phase
    this.run = clamp((this.openingSpeed - 1.7) / 3.55)
    this.loadHeight = this.height
    // 转向内侧脚在前、外侧脚在后时，长时间原地拧会把膝盖拧过中线。
    // 提前把摆动脚落到身下，给承重脚留出绕行空间。
    const plant = this.legs[+(this.first > 0)].start
    const edge = plant.pitch < -1 || plant.at.z > 0.12 ? -0.158 : 0.058
    this.crossing = smooth((-this.first * this.direction * (plant.at.z + edge) - 0.012) / 0.139)
    const free = this.legs[+(this.first < 0)].start
    const extend = smooth((free.at.z - 0.062) / 0.32)
    this.duration = 0.157 - 0.015 * this.run - this.crossing * (0.068 - (0.024 + 0.022 * this.run) * extend)
    const plantInside = this.first === this.direction
    // 步行折返时更早放下摆动腿，先落后跟再承重，原来的支撑脚才有空间转开。
    if (plantInside) this.duration -= (1 - this.run) * 0.022 * smooth((-plant.at.z - 0.041) / 0.124)
    else this.duration -= (1 - this.run) * 0.017 * smooth((plant.at.z - 0.21) / 0.14)
    this.span = 0.211 + 0.011 * this.run + this.crossing * 0.016
    this.quickStep = (1 - this.run) * 0.049
    const next = (this.first > 0 ? 0 : 0.5) + 0.147 - 0.026 * this.run
    // 先定相位前进方向，再多走一小段，避免临界半周处突然反向摆臂。
    this.arc = ((next - phase + 1.5) % 1) - 0.5 + this.quickStep
  }
  private transfer(pos: V, angle: number, turn: number, dt: number) {
    const i = +(this.first > 0)
    this.take(i)
    // 换支撑腿时上一帧的局部坐标随朝向和根位移一起变化。先投到新的根坐标，
    // 再延续足尖相对身体的退让速度，避免蹬地帧被转身带走。
    const { at } = this.legs[i].start
    this.drift.copy(at)
    const floor = 1 - smooth(this.legs[i].start.lift / 0.03)
    at.applyAxisAngle(up, -turn * floor).addScaledVector(
      this.root.clone().sub(pos).applyAxisAngle(up, -angle),
      floor
    )
    // 走路时后脚到身后要留出踝间距，靠前掌旋转交接，避免脚跟被旧方向拉回。
    const trailing = (1 - this.run) * smooth((at.z - 0.18) / 0.15)
    const room = 0.034 - 0.057 * smooth((abs(at.z) - 0.18) / 0.124) + 0.044 * trailing
    at.x = -this.first * max(room, -this.first * at.x)
    this.drift
      .sub(at)
      .multiplyScalar(-1 / dt)
      .clampLength(0, 3.4)
    this.drift.x *= smooth((abs(at.x) - 0.034) / 0.066)
    this.drift.y = 0
    this.legs[i].start.yaw -=
      ((turn * floor) / rad) * (this.first === this.direction ? 0.24 : 0.88 - 2.04 * trailing)
  }
  update(pos: V, angle: number, dt: number, allowed: boolean, speed: number, phase: number, lead: number) {
    const turn = delta(this.yaw, angle)
    this.dt = dt
    this.chest = allowed ? mix(this.chest, lead, 1 - Math.exp(-dt * 39)) : lead
    const rapid = abs(turn) > dt * 3.6 || abs(lead) > 0.134
    this.turning = abs(lead) > 0.025 || abs(turn) > dt * 0.79
    this.landed = false
    this.entered = false
    if (!this.turning || !this.ready) this.openingSpeed = speed
    if (!allowed || !this.ready || this.root.distanceToSquared(pos) > 0.18) {
      this.active = false
      this.armed = true
      this.lag = false
      for (const leg of this.legs) leg.airborne = false
    } else {
      if (!rapid && abs(lead) < 0.065) this.armed = true
      const bracing = this.openingSpeed - speed > 0.42
      if (
        this.armed &&
        !this.active &&
        abs(lead) > (bracing ? 0.345 : 0.46) &&
        abs(turn) > dt * 2.7 &&
        speed < 2.32
      ) {
        this.begin(turn, phase)
      }
    }
    if (this.active && dt > 0) {
      this.spin += turn / rad
      this.landed = this.time < this.duration && this.time + dt >= this.duration
      this.time += dt
      if (this.landed) {
        this.transfer(pos, angle, turn, dt)
      }
      if (this.time >= this.duration + this.span) this.active = false
    }
    const u = clamp(this.time / (this.duration + this.span))
    this.curve = this.active ? 0 : clamp(this.curve + dt / 0.104)
    const load = this.active ? sin(PI * (u + u * (1 - u) * 0.44)) ** 1.64 : 0
    this.sink = load * 0.057
    this.shift = load * this.first * (smooth((this.time - this.duration + 0.052) / 0.144) - 0.5) * 0.046
    this.ahead = lead
    this.root.copy(pos)
    this.yaw = angle
    this.ready = allowed
  }
  body(height: number, dt: number) {
    // 刚跑停就转身时，延续收步时已有的屈膝高度，避免先站直再下蹲。
    if (this.active) {
      const u = this.time / (this.duration + this.span)
      const dip = mix(this.loadHeight, 0.837 - this.run * 0.018, smooth(u / 0.42))
      const goal = mix(dip, height, smooth((u - 0.52) / 0.48))
      this.height += clamp(goal - this.height, -dt * 0.87, dt * 0.79)
    } else if (this.turning) this.height += clamp(height - this.height, -dt * 0.87, dt * 0.79)
    else this.height = height
    return this.height
  }
  get pace() {
    return this.active
      ? this.openingSpeed * (0.75 - 0.27 * this.run) * (1 - smooth((this.time - this.duration) / this.span))
      : 0
  }
  balance(phase: number, dt: number) {
    // 小碎步的落脚时机可以提前，但胸肩、手臂必须带着惯性完成交接。
    if (this.active) {
      const take = smooth(this.time / this.duration)
      phase -= this.quickStep * take * (1 - smooth((this.time - this.duration) / this.span))
    }
    if (this.active) this.lag = true
    if (this.lag) {
      const gap = ((phase - this.pose + 1.5) % 1) - 0.5
      const shift = clamp(gap, -1.12 * dt, 2.12 * dt)
      this.pose = (1 + this.pose + shift) % 1
      this.lag = this.active || shift !== gap
    } else this.pose = phase
    return this.pose
  }
  get handover() {
    if (!this.active || (this.time > this.duration && !this.landed)) return undefined
    return (1 + this.phase + this.arc * smooth(this.time / this.duration)) % 1
  }
  opening(j: number) {
    return j === this.first ? this.entered : this.landed
  }
  place(j: number, goal: V, pitch: number, yaw: number) {
    if (!this.active) {
      // 跑弯时前脚稍收短并向弯心迈开，让身体从落点旁经过。
      // 连续的小弧线不重排步频，已着地的一侧仍由锁点约束。
      const turn = smooth((this.openingSpeed - 2.35) / 2.7) * smooth((-j * this.ahead - 0.06) / 0.61)
      const place = this.ready ? turn * smooth((-goal.z - 0.029) / 0.17) * smooth(this.curve) : 0
      goal.x += j * place * 0.103
      goal.z += place * 0.078
      return { pitch, yaw }
    }
    const first = j === this.first
    const { start } = this.legs[+(j < 0)]
    const lead = this.ahead
    const open = this.time / this.duration
    const u = first ? clamp(open) : clamp((this.time - this.duration) / this.span)
    const step = smooth(u)
    const lift = max(0, goal.y - sole(pitch))
    const up = sin(PI * u) ** 1.37
    if (first) {
      const moving = smooth((this.time - this.duration) / this.span)
      // 先把膝盖引到新方向，脚尖略向转弯内侧打开，为下一步留位置。
      const outside = j * this.direction > 0
      const reach = outside ? -0.115 - 0.025 * (1 - this.run) : -0.005 + 0.056 * (1 - this.run)
      const landing = j * (outside ? 0.121 : 0.174)
      goal.x = mix(mix(start.at.x, landing, step) + j * 0.036 * up, goal.x, moving)
      goal.z = mix(mix(start.at.z, reach, step), goal.z, moving)
      if (open < 1) {
        const carry = this.duration * open * (1 - open) ** 2 * smooth(start.lift / 0.026)
        goal.x += start.velocity.x * carry
        goal.z += start.velocity.z * carry
      }
      const settle = smooth((this.time - this.duration - 0.042) / (0.149 - 0.058 * this.run))
      pitch = mix(mix(start.pitch, 9.3, step) - 13 * up, pitch, settle)
      yaw = mix(mix(start.yaw, -j * 6 + lead * (outside ? 8 : 19), step), yaw, moving)
      const arc = 0.087 - 0.032 * this.crossing - 0.035 * smooth(start.lift / 0.12)
      goal.y = sole(pitch) + mix((1 - step) * start.lift + up * arc, lift, moving)
    } else if (open < 1) {
      goal.copy(start.at)
      // 身体越过支撑脚时，压力顺着鞋底滚到前掌。换脚前就抬跟，给膝部留出屈伸余量。
      const current = this.legs[+(j < 0)].current
      const trail = smooth((current.at.z + Math.min(this.dt, 0.015) * current.velocity.z - 0.081) / 0.442)
      const heel = mix(start.pitch < -1 || start.at.z > 0.12 ? -17 : 9, -46, trail)
      const plant = smooth(open / 0.53)
      const slide = smooth((start.lift - 0.002) / 0.023) * plant
      goal.z = mix(start.at.z, clamp(start.at.z, -0.119, 0.228), slide)
      goal.x = mix(start.at.x, j * 0.151, slide)
      // 疾跑中脚尖已在身后，继续贴地到旋身结束会把整只脚向外拖。
      // 顺着惯性抬跟，另一条腿落下时后脚已开始回收。
      const push =
        this.run * this.crossing * smooth((start.at.z - 0.21) / 0.14) * (1 - smooth(start.lift / 0.04))
      // 外脚在髋后时，重心已经越过脚跟。让它绕前掌旋转，避免拧身时靴跟横扫。
      // 内脚在髋前时，先落跟再屈膝收脚，把支撑交给正从后方迈来的另一只脚。
      const outer = j * this.direction > 0
      const roll = outer ? smooth((start.at.z + 0.05 * (1 - this.run)) / 0.048) : 0
      const inside = outer ? 0 : this.run * smooth((0.075 - start.at.z) / 0.127)
      const liftOff = inside * (1 - smooth(start.lift / 0.047)) * smooth((open - 0.26) / 0.74)
      goal.z -= push * 0.13 * smooth(open / 0.89)
      goal.z += liftOff * 0.155
      pitch = mix(start.pitch, mix(heel, -46, push), plant)
      pitch = mix(pitch, Math.min(pitch, -16), roll * smooth(open / 0.35))
      pitch = mix(pitch, 6, slide * inside) - 11 * liftOff
      const limit = outer ? 29 - 19 * smooth((start.at.z - 0.093) / 0.081) : 9
      const heelTurn = -clamp(this.spin, -limit, limit)
      const drive = smooth((start.at.z - 0.11) / 0.145) * roll * (1 - this.run)
      pitch = mix(pitch, -13, drive * plant)
      const brace = (outer ? 0 : 1 - this.run) * smooth((-start.at.z - 0.052) / 0.108)
      pitch = mix(pitch, 18, brace * plant)
      const point =
        this.direction * (25 + 18 * drive + (outer ? 0 : 7 * (1 - this.run))) * smooth(open / 0.87)
      yaw = start.yaw + mix(heelTurn, point, Math.max(this.crossing, brace))
      goal.y = sole(pitch) + start.lift * (1 - plant) + push * 0.057 * smooth(open / 0.75) + 0.035 * liftOff
    } else {
      // 先提膝跟上新方向，在小腿前摆最快前就把轨迹交给正常跑姿。
      const release = smooth(u + 0.46 * this.run * u * (1 - u))
      goal.x = mix(start.at.x, goal.x, release) + j * 0.042 * up
      goal.z = mix(start.at.z, goal.z, release)
      if (!this.landed && start.lift < 0.015) goal.addScaledVector(this.drift, this.span * u * (1 - u) ** 6)
      pitch = mix(start.pitch, pitch, release) - 12 * up
      yaw = mix(start.yaw, yaw, step) + lead * 10 * up
      goal.y = sole(pitch) + mix(start.lift, lift, release) + (0.068 - 0.031 * this.run) * up
    }
    return { pitch, yaw }
  }
  remember(j: number, goal: V, pitch: number, yaw: number) {
    const leg = this.legs[+(j < 0)]
    const a = leg.current
    if (this.dt > 0)
      a.velocity
        .copy(goal)
        .sub(a.at)
        .multiplyScalar(1 / this.dt)
        .clampLength(0, 5.5)
    a.at.copy(goal)
    a.pitch = pitch
    a.yaw = yaw
    a.lift = max(0, goal.y - sole(pitch))
    // 只有先抬靴再触地才计作一步。旋身时脚跟与前掌换支点不重复计数。
    const impact = this.ready && leg.airborne && a.lift <= 0.004
    leg.airborne = this.ready && !impact && (leg.airborne || a.lift > 0.015)
    return impact
  }
}
