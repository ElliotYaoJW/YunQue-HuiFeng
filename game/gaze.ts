import { Quaternion, Vector2, Vector3 } from 'three'

// 模拟注视时的短暂扫视。每个点之间多数时间都保持焦点，换目标的动作只占很短一段。
// 每个周期首尾的姿态相同，定格或拖动时间线不会额外推进。
const glance = [
  [0, 0, 0],
  [1.27, 0.61, -0.44],
  [1.65, 5.11, -1.6],
  [2.68, -1.23, 0.1],
  [3.84, -3.19, 2.31],
  [4.25, -4.94, 0.83],
  [5.07, -0.22, 0.09],
  [6.93, 4.87, 2.11],
  [7.23, 9.54, 2.85],
  [8.92, 7.38, 0.26],
  [9.43, 0.15, -0.11],
  [10.85, -0.87, -0.21],
  [11.46, -1.61, -0.42],
  [12.42, -8.49, -1.77],
  [13.64, -6.26, 0.29],
  [14.21, -4.78, 0.67],
  [14.68, -1.12, -0.08],
  [15.96, 0, 0],
]
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const clamp = (v: number, n: number) => Math.max(-n, Math.min(n, v))

export class Gaze {
  private point = new Vector3()
  private inverse = new Quaternion()
  private aim = new Vector2()
  private time = -1
  private scan = new Vector2()

  // 视线先到，随后颈部才顺势转过去。大部分时间只动眼，观察较久才跟头。
  // 复用同一条目光时间线。以绝对相位采样，切换半速、定格或逐帧时不漂移。
  follow(time: number, relaxed: number) {
    const t = time % 16.37
    this.scan.set(0, 0)
    if (relaxed > 0) {
      for (let i = 1; i < glance.length; i++) {
        const [at, x, y] = glance[i]
        if (t <= at) break
        const slide = ease((t - at - 0.019) / 0.375)
        this.scan.x += (x - this.scan.x) * slide
        this.scan.y += (y - this.scan.y) * slide
      }
      this.scan.multiplyScalar(relaxed * 0.671)
    }
    return this.scan
  }

  // 目标先从世界坐标转到双眼中点。眼睛单独转动的范围较小，大角度留给头与肩。
  update(
    output: Vector2,
    time: number,
    dt: number,
    intent: number,
    speed: number,
    head: Quaternion,
    pivot: Vector3,
    yaw: number,
    root: Vector3,
    focus?: Vector3
  ) {
    const tick = time % 16.37
    let i = 1
    while (i < glance.length - 1 && glance[i][0] < tick) i++
    const curr = glance[i],
      prev = glance[i - 1]
    const slide = ease(1 + (tick - curr[0]) / 0.081)
    const roam = (1 - 0.91 * intent) * (1 - 0.87 * ease(speed / 2.56))
    const x = prev[1] + (curr[1] - prev[1]) * slide
    const y = prev[2] + (curr[2] - prev[2]) * slide
    let side = output.x * 1.24 + roam * x - this.scan.x * 0.78,
      vertical = output.y + roam * (y - 0.57) - this.scan.y * 0.78
    if (focus) {
      const d = this.point.subVectors(focus, root)
      const z = d.z * Math.cos(yaw) + d.x * Math.sin(yaw)
      d.x = d.x * Math.cos(yaw) - d.z * Math.sin(yaw)
      d.z = z
      d.sub(pivot).applyQuaternion(this.inverse.copy(head).invert())
      d.y -= 0.107
      d.z += 0.067
      const range = Math.max(0.1, Math.hypot(d.x, d.z))
      const far = ease((-d.z / range + 0.02) / 0.55)
      side += (clamp(Math.atan2(-d.x, -d.z) * 68, 18) - side) * far
      vertical += (1.8 - clamp(Math.atan2(d.y, range) * 66, 10) - vertical) * far
    }
    const snap = this.time < 0 || time < this.time - 0.001 || time - this.time > 0.34
    const alpha = snap ? 1 : 1 - Math.exp(-dt * 39)
    this.aim.x += alpha * (clamp(side, 18.6) - this.aim.x)
    this.aim.y += alpha * (clamp(vertical, 11.9) - this.aim.y)
    if (dt > 0 || snap) this.time = time
    output.copy(this.aim)
    // 向下看时上睑轻轻跟随眼球，下睑保持支撑。面部进入战斗时只略收眼角。
    return Math.min(0.251, Math.max(0.061, 0.091 + 0.055 * intent + 0.0063 * (this.aim.y - 2.8)))
  }
}
