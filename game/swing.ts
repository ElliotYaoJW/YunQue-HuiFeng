import { clamp, type V } from './core'
import { v } from './poses'

const { PI, exp, sin, cos, sqrt } = Math
const rad = PI / 180
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}

// 临界阻尼的解析解。转身、收步或换档会改写腿的步态相位，手臂仍保留自己的位置与角速度。
class Follow {
  private speed = 0
  constructor(public value = 0) {}
  snap(goal: number) {
    this.speed = 0
    this.value = goal
    return goal
  }
  step(goal: number, dt: number, rate: number) {
    const error = this.value - goal
    const c = this.speed + rate * error
    const fall = exp(-dt * rate)
    this.value = goal + (error + c * dt) * fall
    this.speed = (this.speed - rate * c * dt) * fall
    return this.value
  }
}

class Arm {
  shoulder = new Follow(-7)
  forearm = new Follow(24)
  wrist = new Follow()
  roll = new Follow()
}

// 非持剑时由上臂发起、肘和腕依次跟进。用骨长重建手腕目标和肘关节朝向，
// 与双手握剑共用末端求解器，拔剑中途也能从当前位置过渡。
export class Swing {
  private arms = [new Arm(), new Arm()]
  private runWeight = new Follow()
  private motion = new Follow()
  private lastSpeed = 0
  private impulse = new Follow()
  private twist = new Follow()
  private shoulders = new Follow()
  private pitch = new Follow()
  private lean = new Follow()
  private tracking = false
  private clock = 0
  press = 0
  stride = 0
  pace = 0
  update(phase: number, speed: number, weight: number, run: number, fast: number, lead: number, dt: number) {
    if (!dt) return
    this.clock += dt
    const drive = clamp((speed - this.lastSpeed) / (dt * 13), -1, 1)
    this.lastSpeed = speed
    const press = (this.press = this.impulse.step(drive, dt, 23))
    const w = (this.stride = this.motion.step(weight, dt, 35))
    const pace = (this.pace = this.runWeight.step(weight * run, dt, 30))
    const turn = this.twist.step(lead, dt, 27)
    const rate = 34 + 12 * pace
    for (const [i, arm] of this.arms.entries()) {
      const j = i === 0 ? 1 : -1
      const angle = phase * 2 * PI + i * (PI - 0.074)
      // 上臂先制动，前臂在惯性下走完弧线。快跑时向后送肘，前摆的手略向身体中线靠拢。
      const sweep = -cos(angle + 0.48 + 0.28 * pace)
      const follow = -cos(angle + 0.34 + 0.18 * pace)
      const loop = sin(2 * angle + 0.12)
      const breath = 0.96 * cos(this.clock * 2.64 + i * 0.32)
      const carry = 1 - i * 0.041
      const upper = -7.5 + breath * (1 - w) + (-1.4 + 20.8 * sweep * carry + 1.45 * loop) * w
      const lower = 23.7 + breath + (-5.6 + 29 * follow * carry - 2.2 * loop) * w
      const sprint = -21.3 + (34.1 + 6.8 * fast) * sweep * carry + 2.1 * loop
      const reach = 76.2 + (40.4 + 6.1 * fast) * follow * carry - 2.5 * loop
      arm.shoulder.step(mix(upper, sprint, pace) - 4.6 * press + 6.5 * j * turn, dt, rate)
      arm.forearm.step(mix(lower, reach, pace) + 3.3 * press + 3.6 * j * turn, dt, rate - 1.7)
      arm.roll.step(sweep * w, dt, rate)
      arm.wrist.step(w * sin(angle + 0.12), dt, rate - 6)
    }
  }
  posture(turn: number, bow: number, lean: number, dt: number, tracking: boolean) {
    const follow = tracking && this.tracking
    this.tracking = tracking
    // 急收脚时肩背仍带着前冲惯性，比髋部稍晚回正。
    const brake = clamp(-this.press)
    return {
      turn: follow ? this.shoulders.step(turn, dt, 50 - 8 * brake) : this.shoulders.snap(turn),
      bow: follow ? this.pitch.step(bow, dt, 42 - 14 * brake) : this.pitch.snap(bow),
      lean: follow ? this.lean.step(lean, dt, 49 - 7 * brake) : this.lean.snap(lean),
    }
  }
  shrug(j: number) {
    const arm = this.arms[+(j < 0)]
    const drive = arm.roll.value
    return {
      yaw: j * drive * (3.4 + 1.2 * this.pace),
      rise: j * (drive * (2.3 + 0.7 * this.pace) + this.press * 1.6),
    }
  }
  target(j: number, shoulder: V) {
    const arm = this.arms[+(j < 0)]
    const pace = this.pace
    const drive = arm.roll.value
    const lag = arm.wrist.value
    const alpha = arm.shoulder.value * rad,
      beta = arm.forearm.value * rad
    const handZ = shoulder.z - 0.296 * sin(alpha) - 0.261 * sin(beta)
    const ahead = smooth((-handZ - 0.056) / 0.374)
    const hip = smooth((handZ + 0.326) / 0.298)
    const guard = j < 0 ? 0.013 : 0
    // 躯干转动时两臂随肩偏移，经过腰际时绕开左侧的剑鞘、腰带和衣襟。
    const far = j * shoulder.x - 0.19
    const rest = (1 - this.stride) ** 2
    // 制动时腕部还在后摆。略打开肘，手掌从腰封外绕过，前摆时自然收回。
    const balance = 0.044 * Math.abs(this.twist.value) + 0.027 * clamp(-this.press)
    // 步行时前臂经过腰侧褶片，主动留出少量间隙。左侧已有剑鞘的偏移量。
    const open = clamp(this.stride - pace)
    const clearance = (j > 0 ? 0.039 : 0.022) + 0.089 * pace * (1 - pace)
    const elbow =
      0.25 +
      0.024 * pace +
      0.011 * lag -
      0.013 * drive +
      0.48 * far +
      guard -
      0.014 * rest +
      0.014 * open +
      0.43 * balance -
      0.013 * ahead
    const wrist =
      0.27 +
      guard * 1.7 +
      clearance * open * hip +
      (0.046 + 0.018 * pace + guard) * hip -
      (0.085 + 0.009 * pace) * ahead +
      0.005 * lag +
      0.029 * clamp(this.press) * hip -
      (0.035 + guard) * rest -
      (0.012 + guard * 1.6) * pace ** 2 * hip +
      balance * hip
    const dx = j * elbow - shoulder.x
    const ex = j * (wrist - elbow)
    const a = sqrt(Math.max(0, 0.296 ** 2 - dx ** 2))
    const b = sqrt(Math.max(0, 0.261 ** 2 - ex ** 2))
    const upper = v(dx, -a * cos(alpha), -a * sin(alpha))
    const lower = v(ex, -b * cos(beta), -b * sin(beta))
    return {
      end: lower.add(upper).add(shoulder),
      pole: upper.normalize(),
      relax: -1.5 + (8.1 - 6 * pace) * drive - 4.1 * lag,
      pronate: j * (19.7 + 7.4 * lag - 3.4 * pace),
      roll: j * (1.3 * drive - 2.5 * lag - 2.6 * (1 - pace)),
    }
  }
}
