import { walk, jog, sprint } from './gaitData'
import { v, key } from './poses'
import { clamp } from './core'
import { Swing } from './swing'

const { PI, sin, cos, abs, min, max, hypot } = Math
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}
const rad = PI / 180
type Clip = number[][]

function sample(clip: Clip, phase: number, i: number) {
  const n = clip.length,
    k = phase * n,
    j = Math.floor(k)
  const p = clip[(j - 1 + n) % n][i],
    a = clip[j % n][i],
    b = clip[(j + 1) % n][i],
    q = clip[(j + 2) % n][i]
  const u = k - j
  return a + 0.5 * u * (b - p + u * (2 * p - 5 * a + 4 * b - q + u * (-p + 3 * a - 3 * b + q)))
}

// 时间以单脚离地到下次着地为一，空间以米为单位。根据动捕调整到本角色的靴长和腿长。
// 足踝绕地面支点滚动时的水平速度就是曲线两端的斜率，避免落地前突然伸膝。
const walkArc = [0, 0.395, 0.352, 0.28, 0.179, 0.065, -0.05, -0.167, -0.265, -0.33, 0]
const runArc = [0, 0.493, 0.525, 0.528, 0.472, 0.35, 0.187, 0.011, -0.172, -0.304, 0]
const walkLift = [0, 0.016, 0.03, 0.041, 0.046, 0.044, 0.038, 0.03, 0.028, 0.016, 0]
const runLift = [0, 0.034, 0.11, 0.183, 0.278, 0.29, 0.189, 0.124, 0.079, 0.045, 0]
function arc(path: number[], u: number, start = 0, end = 0, first = 0, last = 0) {
  const n = path.length - 1
  const k = min(n - 1, Math.floor(u * n))
  const t = u * n - k
  const a = k === 0 ? start : path[k]
  const b = k + 1 === n ? end : path[k + 1]
  const p = k === 0 ? first / n : (b - (k === 1 ? start : path[k - 1])) * 0.5
  const q = k + 1 === n ? last / n : ((k + 2 === n ? end : path[k + 2]) - a) * 0.5
  return mix(a, b, t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * p - t * q)
}
function ankle(angle: number) {
  const roll = angle * rad
  return 0.105 * sin(roll) + (angle < 0 ? -0.193 : 0.063) * (1 - cos(roll))
}
function rocker(f: number, run: number) {
  const roll =
    17.5 * (1 - smooth(f / 0.119)) - 47 * smooth((f - 0.368) / 0.294) + 64.5 * smooth((f - 0.662) / 0.304)
  const launch =
    10.8 * (1 - smooth(f / 0.092)) -
    59 * smooth((f - 0.125) / 0.247) +
    29 * smooth((f - 0.38) / 0.213) -
    22 * smooth((f - 0.611) / 0.101) +
    65 * smooth((f - 0.712) / 0.217) -
    2.2 * smooth((f - 0.929) / 0.071)
  return mix(roll, launch, run)
}

// 走路与跑步的支撑期长度不一样。按相同的落脚相位分别采样整条腿，
// 再混合踝轨迹，避免减速时还在空中的脚被拉回蹬离前一刻。
function track(f: number, run: number, fast: number, stride: number, lateral: number) {
  const limited = clamp(stride / 1.475, 0.35, 1)
  const step = (run ? 0.278 - 0.051 * fast : 0.552) - lateral * 0.056
  const flight = clamp((f - step) / (1 - step))
  const swing = sin(PI * flight) ** 2
  const pitch = rocker(f, run) * limited
  const height = run ? arc(runLift, flight) * (0.68 + 0.32 * fast) : arc(walkLift, flight)
  const lift = max(0, height) * mix(limited, 1, 0.42)
  const landing = run ? -0.213 - 0.018 * fast : -0.351 * limited
  const pinned = (time: number) => landing + time * stride + ankle(rocker(time, run) * limited)
  let lower = landing + f * stride + ankle(pitch)
  if (flight > 0) {
    const takeoff = pinned(step)
    const contact = pinned(0)
    const speed = (1 - step) * stride
    const push = (takeoff - pinned(step - 0.001)) * (1 - step) * 1000
    const scale = limited * (run ? 0.86 + 0.14 * fast : 1)
    lower =
      arc(run ? runArc : walkArc, flight, takeoff / scale, contact / scale, push / scale, speed / scale) *
      scale
  }
  return { swing, pitch, lift, lower }
}

// 一个完整步态周期含两次落地。左右相位差半周，运动曲线由重定向后的真人步态提供。
// 脚掌受地面约束时，用实际步幅校正位移。离地后再平滑交回捕捉轨迹。
export class Gait {
  arms = new Swing()
  phase = 0.26
  weight = 0
  speed = 0
  steps = 0
  stride = 1.4
  nx = 0
  nz = -1
  run = 0
  fast = 0
  strafe = 0
  backward = 0
  private trail = [0, 0]
  private torso = 0.26
  private sample(side: number, i: number, phase = this.torso) {
    const f = (phase + (side < 0 ? 0.5 : 0)) % 1
    return mix(sample(walk, f, i), mix(sample(jog, f, i), sample(sprint, f, i), this.fast), this.run)
  }
  update(velocity: number, dx: number, dz: number, dt: number, ground: boolean, slope = 0, turning = false) {
    const desired = ground ? velocity : 0
    const was = this.weight
    const len = hypot(dx, dz)
    if (desired > 0.05) {
      // 连续反向时线速度可能短暂接近零，但重心已交给另一只脚，不能按站立起步重置相位。
      if (was < 0.02 && !turning) this.phase = 0.262
      const ease = was < 0.08 ? 1 : 1 - Math.exp(-dt * 21)
      this.nx = mix(this.nx, len > 0.1 ? dx / len : 0, ease)
      this.nz = mix(this.nz, len > 0.1 ? dz / len : -1, ease)
    }
    const slim = desired > 0 ? 0.068 : 0.086
    this.speed = mix(this.speed, desired, 1 - Math.exp(-dt / slim))
    this.weight = mix(this.weight, smooth(desired / 0.88), 1 - Math.exp(-dt * (desired > 0.1 ? 17 : 23)))
    if (this.weight < 0.0001) {
      this.weight = this.speed = 0
      return
    }
    this.strafe = smooth(abs(this.nx))
    this.backward = smooth(this.nz)
    this.run = smooth((this.speed - 1.65) / 2.1)
    this.fast = smooth((this.speed - 3.28) / 1.73)
    const cadence =
      (mix(clamp(0.59 + 0.313 * this.speed, 0.58, 1.17), 1.16 + this.speed * 0.101, this.run) +
        0.13 * this.strafe) *
      (1 + slope * (0.16 - 0.055 * this.run))
    this.stride = clamp(this.speed / cadence, 0.41, 3.22)
    const delta = dt * cadence * clamp(max(desired, this.speed) / 0.58)
    if (ground && desired > 0.5 && Math.floor((this.phase + delta) * 2) !== Math.floor(this.phase * 2))
      this.steps++
    this.phase = (this.phase + delta) % 1
  }
  follow(torso: number, lead: number, dt: number) {
    this.torso = torso
    // 记下每条腿蹬离时的动作幅度。跑转走时让已抬起的膝盖跨过身体，
    // 等脚掌越过支撑腿再并入较短的步幅，避免在半空中抢先回踩。
    for (let i = 0; i < 2; i++) {
      const f = (this.phase + 0.5 * i) % 1
      this.trail[i] = f < 0.25 || this.weight < 0.03 ? this.run : max(this.trail[i], this.run)
    }
    this.arms.update(torso, this.speed, this.weight, this.run, this.fast, lead, dt)
  }
  body(t: number, breath: number, sheathed: boolean) {
    const v = (i: number) => this.sample(1, i)
    const run = this.run,
      fast = this.fast,
      w = this.weight,
      side = this.strafe
    const swing = cos(this.torso * PI * 2 + 0.25)
    // 髋的升降要踩准脚掌，转向后上身仍带着上一拍的惯性。
    const hips = this.sample(1, 1, this.phase),
      center = mix(0.84, mix(0.837, 0.857, fast), run)
    const mean = mix(0.908, 0.882, run) - 0.062 * side - 0.026 * this.backward
    // 步行单腿支撑时将髋推高，双脚交接时曲膝卸力。跑姿保留飞行阶段的动捕曲线。
    const rise = (hips - center) * mix(0.54, 0.78, run) - 0.014 * (1 - run) * cos(4 * PI * this.phase)
    const height = mean + rise * (1 - 0.39 * clamp(side + this.backward))
    // 肩与胯反向扭转。持剑侧缩小振幅，左手以肘带腕。
    const angle = this.torso * PI * 2
    const turn = v(4) * mix(1.1, 0.88, run) - 2.65 * cos(angle - 0.17) + this.nx * 6,
      lean = v(5) * mix(0.48, 0.79, run) + this.nx * 4 - mix(1.9, 1.33, run) * sin(angle - 0.17)
    const carry = sheathed ? 2.5 + 0.92 * cos(angle * 2 - 0.73) : 0
    const bow =
      mix(3.05 + carry, 10.2 + 4.5 * fast, run) +
      (0.64 + 0.58 * run) * (v(6) + 6 * (1 - run)) -
      4.2 * this.backward
    const right = mix(0.048 + 0.145 * swing, 0.126 + 0.084 * swing, run)
    const ry = 0.819 + 0.061 * run + 0.047 * fast + 0.024 * swing + abs(swing) * 0.029
    const fore = this.sample(-1, 12)
    const ly =
      0.788 +
      0.218 * run +
      0.042 * fast +
      0.042 * swing +
      0.065 * run * swing +
      (0.45 + this.sample(-1, 11) - 0.18 * run) * 0.49
    const lz = -0.066 - 0.208 * run - 0.153 * swing + 0.72 * (fore + 0.063)
    const freeZ = -0.054 + 0.16 * swing - 0.162 * run + 0.63 * (v(12) + 0.065)
    const freeY = 0.799 + 0.225 * run - 0.053 * swing - 0.08 * run * swing
    const guard = clamp((side + this.backward) * 1.12) * Number(!sheathed)
    return key(
      t,
      mix(0.342, sheathed ? 0.265 : 0.325, w),
      mix(0.848 + breath, sheathed ? freeY : mix(ry, 1.06 + 0.023 * swing, guard), w),
      mix(-0.169, sheathed ? freeZ : mix(right, -0.302 + 0.042 * swing, guard), w),
      mix(69, mix(132 + 19 * run + 3.9 * swing, 47 + 8 * swing, guard), w),
      mix(-34, mix(-24 + 9 * run - 3.2 * swing, 9 + 4 * swing, guard), w),
      mix(6, turn, w),
      mix(5, bow, w),
      mix(-2, lean, w),
      mix(0.026, 0.94 - height, w),
      mix(-0.281, -0.267 - 0.028 * run, w),
      mix(0.842 + breath, mix(ly, 1.03 + 0.019 * swing, guard), w),
      mix(-0.21, mix(lz, -0.335 - 0.047 * swing, guard), w),
      0.091 * (1 - w)
    )
  }
  get hipX() {
    return this.sample(1, 0) * this.weight * 1.03
  }
  get hipYaw() {
    // 跑姿原始朝向混有采集者的前进方向。以落脚侧为准恢复髋和胸椎之间的反向扭转。
    const drive = cos(this.torso * PI * 2 + this.run * 0.52 - 0.14)
    return (this.sample(1, 2) * 0.8 + mix(2.6, 8.1, this.run) * drive - 21 * this.nx) * this.weight
  }
  get hipRoll() {
    return this.sample(1, 3) * this.weight * 0.7
  }
  foot(j: number, restX: number, restZ: number) {
    const f = (this.phase + (j < 0 ? 0.5 : 0)) % 1
    const i = +(j < 0)
    const carry = smooth((f - 0.178) / 0.092) * (1 - smooth((f - 0.543) / 0.265))
    const r = mix(this.run, this.trail[i], carry),
      fast = this.fast,
      w = this.weight
    const lateral = this.strafe,
      back = this.backward
    const measured = (i: number) => this.sample(j, i, this.phase)
    const stride = this.stride
    const walk = track(f, 0, 0, min(1.48, stride), lateral)
    const run = track(f, 1, fast, max(2.19, stride), lateral)
    const swing = mix(walk.swing, run.swing, r)
    const pitch = mix(walk.pitch, run.pitch, r)
    const lift = mix(walk.lift, run.lift, r)
    const lower = mix(walk.lower, run.lower, r)
    const width = max(0.063, 0.077 + (measured(7) - 0.058) * 0.42 * swing)
    // 锁定时使用侧向并步和后撤小跳。支撑脚沿地面等速退回，
    // 下一只脚离地后再追上，不能把向前跑的动作简单倒放。
    const slide = clamp(lateral + back)
    const support = mix(0.5, mix(0.285, 0.229, lateral), r)
    const length = min(stride * support, 0.583),
      liftT = clamp((f - support) / (1 - support))
    const u = smooth(liftT)
    const travelRate = stride * (1 - support) * 0.047
    const release = liftT < 0.5 ? liftT : liftT - 1
    const offset =
      f < support
        ? length * (f / support - 0.5)
        : length * (0.5 - u) + travelRate * (release / 0.047) * Math.exp(-((release / 0.081) ** 2))
    const unroll = mix(0, mix(-10, 12, smooth((f - 0.06) / 0.26)), back)
    const toePitch = unroll * (1 - u) - 10 * back * u + sin(liftT * PI) * 9
    const incline = mix(pitch, toePitch, slide) * w
    const roll2 = incline * rad
    const floatY = sin(PI * liftT) ** 1.37 * (0.114 + 0.043 * r)
    const groundY = 0.105 * cos(roll2) + max(-0.193 * sin(roll2), 0.063 * sin(roll2))
    const stepX = mix(j * width - this.nx * lower, j * (0.113 + 0.155 * lateral) - this.nx * offset, slide)
    const stepZ = mix(-this.nz * lower, -this.nz * offset - j * this.nx * 0.092, slide)
    const goal = v(
      mix(restX, stepX, w),
      groundY + mix(lift, floatY, slide) * smooth(2.9 * w),
      mix(restZ, stepZ, w)
    )
    return {
      goal,
      pitch: incline,
      yaw: w * (-this.nx * 18 + j * 4),
      knee: v(j * 0.122 + this.nx * 0.32, 0, -1),
    }
  }
}
