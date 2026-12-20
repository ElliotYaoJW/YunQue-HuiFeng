import { V, clamp, delta } from './core'
import { v, qr } from './poses'

const up = v(0, 1, 0)
const rad = Math.PI / 180
const smooth = (u: number) => {
  u = clamp(u)
  return u * u * (3 - 2 * u)
}
const foot = () => ({ point: v(), offset: v(), anchor: 0, release: 0, held: false, lift: 0, swivel: 0 })

// 步频来自实测动作，起步加速和转向时鞋底轨迹却未必与当前帧的根位移一致。
// 在地面接触区间锁住脚跟或前掌的世界坐标。只有支撑点换端时，才沿鞋底平移锚点。
export class Contact {
  private legs = [foot(), foot()]
  private previous = v()
  private heading = 0
  private dt = 0
  private enabled = false
  private origin = v()
  private turn = 0
  update(pos: V, yaw: number, dt: number, speed: number, allowed: boolean) {
    const span = this.previous.distanceToSquared(pos)
    const bend = Math.abs(delta(this.heading, yaw))
    this.enabled = allowed && span < 0.245 && bend < 0.43 && (speed < 0.1 || span > 0.000000001 || dt <= 0)
    this.turn = dt > 0 ? bend / dt : 0
    this.previous.copy(pos)
    this.origin.copy(pos)
    this.origin.y = 0
    this.heading = yaw
    this.dt = dt
    if (!this.enabled) {
      for (const a of this.legs) {
        a.held = false
        a.lift = 0
        a.release = 0
        a.offset.set(0, 0, 0)
      }
    }
  }
  place(j: number, goal: V, pitch: number, yaw: number, opening = false, turning = false) {
    if (!this.enabled) return
    const a = this.legs[+(j < 0)]
    if (opening) {
      // 转身中的新一步已经从上一帧最终落点出发，不能再叠加一次旧锚点的误差。
      a.held = false
      a.lift = 0
      a.release = 0
      a.offset.set(0, 0, 0)
    }
    const pivot = pitch < 0 ? -0.193 : 0.063
    const raise = Math.max(0, goal.y - 0.105 * Math.cos(pitch * rad) - pivot * Math.sin(pitch * rad))
    const anchor = v(0, -0.105, pivot).applyQuaternion(qr(-pitch, yaw))
    const world = goal.clone().add(anchor).applyAxisAngle(up, this.heading).add(this.origin)
    world.y = 0
    const falling = raise < a.lift
    a.lift = raise
    if (raise < (falling ? 0.0049 : a.held ? 0.005 : 0.00135)) {
      if (!a.held) {
        a.point.copy(world)
        a.offset.set(0, 0, 0)
        a.swivel = 0
      } else if (a.anchor !== pivot) {
        a.point.add(v(0, 0, pivot - a.anchor).applyAxisAngle(up, this.heading + yaw * rad))
      }
      a.anchor = pivot
      a.held = true
      a.release = 0.104
      a.offset.copy(a.point).sub(world).applyAxisAngle(up, -this.heading)
      // 急转身时，允许脚掌随髋部略转，不把膝盖锁到跨过另一条腿的位置。
      // 旋身结束后保持这一脚已有的活动范围，直到离地。立即收回会让足尖抢走几厘米。
      a.swivel = Math.max(a.swivel, turning ? 1 : 0.16 * smooth((this.turn - 2.8) / 6.3))
      // 急转的支撑期里，起点与落点可能隔着整步。限制实际伸腿距离即可，
      // 不能让相对于旧轨迹的偏移量先把脚从锚点上拖开。
      const limit = 0.161 + 0.536 * a.swivel
      a.offset.clampLength(0, limit)
      const reachZ = Math.abs(goal.z + a.offset.z)
      const width = 0.033 - 0.058 * a.swivel * smooth((reachZ - 0.158) / 0.16)
      if (j * (goal.x + a.offset.x) < width) a.offset.x = width * j - goal.x
      const reach = 0.45 + 0.067 * smooth(-pitch / 43)
      if (Math.abs(goal.z + a.offset.z) > reach && Math.sign(a.offset.z) === Math.sign(goal.z))
        a.offset.z = Math.sign(a.offset.z) * Math.max(0, reach - Math.abs(goal.z))
      goal.add(a.offset)
    } else {
      // 蹬地最后几毫米延续脚尖的世界坐标，尤其是从走路切到冲刺的第一步。
      if (a.held && pivot === a.anchor && raise < 0.025) {
        const until = a.point.clone().sub(world).applyAxisAngle(up, -this.heading)
        const correct = until.clampLength(0, 0.17).sub(a.offset)
        a.offset.addScaledVector(correct.clampLength(0, 2.7 * this.dt), smooth((0.025 - raise) / 0.021))
      }
      a.held = false
      a.release = Math.max(0, a.release - this.dt)
      if (a.release > 0) goal.addScaledVector(a.offset, smooth(a.release / 0.104))
    }
  }
  // 急转后仍在负重的脚容易落到髋部后方。支点不动，提前抬跟，给膝盖保留弯曲空间。
  roll(hip: V, goal: V, pitch: number, yaw: number) {
    if (pitch > 12 || pitch < -64 || goal.z < hip.z + 0.075) return pitch
    const extra = hip.distanceTo(goal) - 0.787
    if (extra <= 0) return pitch
    let move = Math.min(28, extra * 181) * smooth((goal.z - hip.z - 0.075) / 0.118)
    move *= 1 - smooth((-pitch - 39) / 25)
    if (pitch > 0) {
      const heel = v(0, -0.105, 0.063)
      const tip = goal.clone().add(heel.clone().applyQuaternion(qr(-pitch, yaw)))
      const lower = Math.min(pitch, move)
      pitch -= lower
      move -= lower
      goal.copy(tip).sub(heel.applyQuaternion(qr(-pitch, yaw)))
      if (move <= 0) return pitch
    }
    const toe = v(0, -0.105, -0.193)
    const tip = goal.clone().add(toe.clone().applyQuaternion(qr(-pitch, yaw)))
    pitch -= move
    goal.copy(tip).sub(toe.applyQuaternion(qr(-pitch, yaw)))
    return pitch
  }
  // 空中摆腿接近伸直时逐渐收回，给膝盖留一点屈曲余量。触地脚的支点不参与缓冲。
  soften(hip: V, goal: V, pitch: number, settling = 0) {
    const length = Math.hypot(hip.x - goal.x, hip.y - goal.y - settling, hip.z - goal.z)
    const excess = length - 0.782
    if (excess <= 0) return
    const pivot = pitch < 0 ? -0.193 : 0.063
    const air = goal.y - 0.105 * Math.cos(pitch * rad) - pivot * Math.sin(pitch * rad)
    const flex = 0.027 * (1 - Math.exp(-excess / 0.027))
    goal.lerp(hip, (smooth((air - 0.003) / 0.031) * (excess - flex)) / length)
  }
}
