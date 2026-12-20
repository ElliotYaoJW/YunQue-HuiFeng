import * as T from 'three'

const { sin, cos, PI, max, min } = Math
const rad = PI / 180
const clamp = (v: number) => min(1, max(0, v))
const smooth = (v: number) => {
  v = clamp(v)
  return v * v * (3 - 2 * v)
}
export const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const up = v(0, 1, 0),
  back = v(0, 0, 1)
export const q = () => new T.Quaternion()
export const qr = (pitch = 0, yaw = 0, roll = 0) =>
  q().setFromEuler(new T.Euler(-pitch * rad, yaw * rad, roll * rad, 'YXZ'))
export const direction = (a: number, h: number) =>
  v(sin(a * rad) * cos(h * rad), sin(h * rad), -cos(a * rad) * cos(h * rad))

// 动作关键帧控制手、足目标，关节由连续双节逆运动学求解。剑角为从正前朝右的方位和仰角。
// t / 右手 xyz / 剑方位与仰角 / 胸朝向、前压、侧倾 / 下沉 / 左手 xyz / 向前跨步 / 双手握持
export type Key = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
]
export const key = (
  t: number,
  x: number,
  y: number,
  z: number,
  az: number,
  el: number,
  turn: number,
  bow: number,
  side: number,
  sink: number,
  lx: number,
  ly: number,
  lz: number,
  stride: number,
  two = 0
): Key => [t, x, y, z, az, el, turn, bow, side, sink, lx, ly, lz, stride, two]

export const ready = (t: number) => key(t, 0.37, 0.881, -0.21, 58, -35, 6, 5, -2, 0.029, -0.31, 0.957, -0.31, 0.09)
const left = (t: number) => key(t, -0.22, 1.104, -0.565, -96, -17, 72, 21, -7, 0.144, -0.39, 1.27, 0.274, 0.32)
const right = (t: number) => key(t, 0.65, 1.394, -0.31, 113, 28, -42, 4, 9, 0.068, -0.326, 1.022, -0.468, -0.16)
const contact = (t: number) => key(t, 0.062, 1.161, -0.887, 0, -8, 48, 22, -7, 0.127, -0.472, 1.32, 0.244, 0.326)
const overhead = (t: number) => key(t, 0.127, 1.83, -0.327, 13, 133, -9, -9, 3, 0.1, -0.032, 1.71, -0.33, 0.162, 1)
const crush = (t: number) => key(t, 0.053, 1.199, -0.775, 0, -20, 22, 30, 3, 0.153, -0.104, 1.204, -0.65, 0.341, 1)
const deep = (t: number) => key(t, 0.019, 0.684, -0.713, -14, -32, 35, 42, 6, 0.255, -0.088, 0.743, -0.61, 0.38, 1)
// 破甲并非横斩的慢放。握柄、剑尖、后蹬脚在撞击停帧期间都要有稳定的支点。
const pierce = (t: number) =>
  key(t, 0.012, 0.961, -0.901, 0, 16.9, 17, 36, -7, 0.391, -0.006, 0.934, -0.817, 0.605, 1)

// 推车时双掌使用横杆锚点，腰背按负重节奏活动，动作表只控制松紧变化。
export const pushHandle = { x: 0.22, y: 1.08, z: -0.62 } as const
const push = (t: number) =>
  key(
    t,
    pushHandle.x,
    pushHandle.y,
    pushHandle.z,
    90,
    0,
    0,
    24,
    0,
    0.093,
    -pushHandle.x,
    pushHandle.y,
    pushHandle.z,
    0.148
  )
export const moves: Record<string, Key[]> = {
  push: [push(0), push(1)],
  shatter: [
    ready(0),
    key(0.16, 0.253, 1.015, -0.105, -8, 12, -33, 14, -4, 0.159, 0.09, 1.12, -0.33, -0.13, 1),
    key(0.27, 0.213, 0.903, -0.22, -4, 10, -27, 22, 4, 0.292, 0.132, 0.894, -0.118, 0.123, 1),
    pierce(0.42),
    pierce(0.56),
    key(0.7, 0.05, 0.984, -0.751, 0.1, 12, 22, 30, -1, 0.306, 0.01, 0.981, -0.65, 0.466, 1),
    key(0.86, 0.256, 1.239, -0.48, 47, 21, 3, 14, 2, 0.147, -0.283, 1.11, -0.061, 0.257, 0.27),
    ready(1),
  ],
  light1: [
    ready(0),
    right(0.19),
    contact(0.42),
    left(0.64),
    key(0.8, -0.12, 0.99, -0.49, -49, -26, 45, 13, -6, 0.103, -0.42, 1.17, 0.02, 0.22),
    ready(1),
  ],
  light2: [
    left(0),
    key(0.18, -0.24, 0.986, -0.406, -106, -33, 52, 19, 1, 0.127, -0.31, 1.426, 0.15, 0.26),
    key(0.42, 0.038, 1.1, -0.87, 0, -4, 37, 19, 4, 0.137, -0.37, 1.03, -0.132, 0.24),
    key(0.65, 0.694, 1.516, -0.224, 122, 23, -48, 3, 7, 0.067, -0.39, 1.022, -0.43, -0.18),
    right(0.76),
    ready(1),
  ],
  light3: [
    right(0),
    key(0.23, 0.316, 1.106, 0.117, -10, 16, -57, 6, -6, 0.182, -0.3, 1.369, -0.577, -0.216),
    key(0.42, 0.025, 1.175, -0.97, -1, -2, 50, 26, 2, 0.162, -0.444, 1.342, 0.38, 0.39),
    key(0.59, 0.087, 1.139, -0.948, 1, -2, 53, 27, 2, 0.161, -0.428, 1.302, 0.401, 0.39),
    key(0.824, 0.19, 1.286, -0.58, 31, 25, 29, 11, -4, 0.063, -0.329, 1, 0.1, 0.22),
    ready(1),
  ],
  sweep: [
    left(0),
    key(0.16, 0.416, 0.756, -0.013, 141, -17, -71, 29, 11, 0.274, -0.16, 1.01, -0.61, -0.222),
    key(0.42, 0.065, 0.715, -0.828, 0, 6, 41, 34, 4, 0.272, -0.347, 1.112, 0.275, 0.349),
    key(0.64, -0.365, 0.818, -0.201, -156, 5, 130, 26, -8, 0.246, 0.244, 0.917, 0.42, 0.199),
    key(0.79, -0.38, 0.944, -0.331, -108, -9, 85, 21, -7, 0.159, -0.315, 1.12, 0.34, 0.21),
    ready(1),
  ],
  launch: [
    right(0),
    key(0.21, 0.495, 0.566, -0.218, 52, -26, -28, 33, 12, 0.275, -0.521, 1.081, -0.297, -0.194),
    key(0.42, 0.102, 0.847, -0.818, -1, 11, 35, 28, 8, 0.203, -0.446, 1.173, 0.158, 0.303),
    key(0.63, -0.03, 1.897, -0.54, -22, 79, 44, 0, -14, 0.025, -0.572, 1.11, 0.292, 0.254),
    key(0.75, 0.057, 1.863, -0.481, -47, 90, 41, 0, -15, 0.018, -0.59, 1.104, 0.291, 0.258),
    ready(1),
  ],
  air: [
    key(0, 0.116, 1.797, -0.427, -19, 66, 28, 5, -7, 0.05, -0.5, 1.2, 0.148, 0.11),
    right(0.2),
    contact(0.42),
    key(0.71, -0.286, 0.709, -0.52, -67, -35, 73, 37, -4, 0.204, -0.5, 1.353, 0.274, 0.22),
    ready(1),
  ],
  slam: [ready(0), overhead(0.196), crush(0.42), deep(0.548), deep(0.73), ready(1)],
  heavy: [
    overhead(0),
    key(0.21, 0.116, 1.822, -0.46, 4, 96, 0, 1, 0, 0.081, 0, 1.752, -0.416, 0.222, 1),
    crush(0.42),
    deep(0.59),
    deep(0.71),
    key(0.845, 0.261, 0.818, -0.54, 26, -31, 17, 26, 5, 0.146, -0.369, 0.901, -0.17, 0.222),
    ready(1),
  ],
  charge: [
    ready(0),
    overhead(0.39),
    key(0.87, 0.151, 1.81, -0.22, 16, 146, -21, -8, 2, 0.132, -0.055, 1.77, -0.34, 0.179, 1),
    overhead(1),
  ],
  dodge: [
    ready(0),
    key(0.19, 0.346, 0.58, 0.04, 149, -18, -28, 41, 15, 0.235, -0.323, 0.857, -0.519, -0.21),
    key(0.51, 0.546, 0.669, 0.212, 138, 3, -34, 49, 13, 0.312, -0.327, 0.683, -0.621, -0.38),
    key(0.78, 0.508, 0.797, 0.028, 107, -16, -18, 30, 8, 0.205, -0.424, 0.921, -0.48, -0.31),
    ready(1),
  ],
  counter: [
    ready(0),
    key(0.207, 0.479, 0.727, 0.012, 118, -34, -57, 35, 13, 0.248, -0.384, 1.117, -0.534, -0.2),
    key(0.42, 0.035, 1.059, -0.901, 0, 6, 43, 29, 1, 0.205, -0.371, 1.195, 0.34, 0.37),
    key(0.617, -0.3, 1.622, -0.347, -116, 34, 99, 13, -17, 0.142, -0.333, 0.824, 0.28, 0.353),
    key(0.776, -0.252, 1.521, -0.391, -117, 29, 87, 9, -8, 0.112, -0.245, 0.909, 0.205, 0.31),
    ready(1),
  ],
  parry: [
    key(0, 0.221, 1.103, -0.482, -63, 29, -1, 16, 0, 0.13, -0.24, 1.346, -0.325, -0.096),
    key(0.18, 0.313, 1.157, -0.629, -71, 32, 17, 16, -3, 0.156, -0.218, 1.327, -0.383, 0.22),
    key(0.59, 0.283, 1.143, -0.565, -70, 37, 15, 17, -4, 0.133, -0.186, 1.299, -0.389, 0.17),
    ready(1),
  ],
  riposte: [
    key(0, 0.297, 1.153, -0.546, -57, 42, 10, 9, 2, 0.11, -0.17, 1.317, -0.424, 0.21),
    key(0.18, -0.186, 1.557, -0.421, -109, 43, 56, 14, -13, 0.149, -0.32, 1.217, 0.23, 0.21),
    key(0.42, 0.06, 1.19, -0.891, 0, -7, 49, 23, -9, 0.133, -0.433, 1.24, 0.226, 0.3),
    key(0.65, 0.647, 0.831, -0.161, 119, -34, -49, 22, 14, 0.184, -0.271, 1.246, -0.417, -0.257),
    ready(1),
  ],
  ult: [
    key(0, 0.54, 0.673, -0.034, 123, -33, -53, 33, 14, 0.255, -0.396, 1.144, -0.383, -0.17),
    key(0.14, 0.014, 1.223, -0.891, -4, 14, 48, 27, -4, 0.166, -0.392, 1.149, 0.37, 0.331),
    key(0.25, -0.267, 1.588, -0.282, -126, 41, 91, 4, -17, 0.102, -0.203, 1.136, 0.411, 0.24),
    key(0.4, 0.035, 1.076, -0.869, 0, -10, 38, 25, 2, 0.165, -0.406, 1.177, 0.071, 0.224),
    key(0.5, 0.617, 0.812, -0.267, 111, -34, -46, 30, 12, 0.208, -0.431, 1.258, -0.417, -0.217),
    overhead(0.619),
    crush(0.76),
    deep(0.845),
    deep(0.901),
    ready(1),
  ],
  hit: [
    ready(0),
    key(0.25, 0.64, 1.178, -0.152, 58, 22, -28, -29, -15, 0.164, -0.358, 1.417, -0.168, -0.201),
    key(0.6, 0.463, 0.851, -0.159, 66, -26, -14, 17, 7, 0.221, -0.141, 1.09, -0.333, -0.248),
    ready(1),
  ],
  heal: [
    ready(0),
    key(0.3, 0.472, 0.902, -0.062, 71, -28, 14, 5, -4, 0.064, -0.159, 1.081, -0.21, 0.04),
    key(0.55, 0.436, 0.926, -0.143, 72, -34, 6, -5, -2, 0.014, -0.051, 1.566, -0.17, 0.065),
    key(0.72, 0.4, 0.911, -0.123, 71, -37, 7, -8, -1, 0.029, -0.043, 1.569, -0.13, 0.041),
    ready(1),
  ],
  interact: [
    ready(0),
    key(0.44, 0.427, 0.851, 0.012, 117, -24, -31, 22, 7, 0.135, -0.092, 1.145, -0.843, -0.213),
    key(0.69, 0.4, 0.792, 0.058, 115, -23, -24, 26, 7, 0.114, -0.102, 1.093, -0.799, -0.201),
    ready(1),
  ],
  win: [
    ready(0),
    key(0.19, 0.685, 1.464, -0.212, 74, 20, -18, -5, 6, 0.039, -0.443, 1.187, -0.36, -0.135),
    key(0.41, 0.271, 1.323, -0.47, -66, 52, 31, 8, -6, 0.084, -0.253, 1.157, -0.353, 0.13),
    key(0.68, 0.106, 1.296, -0.513, -68, 39, 24, 6, 0, 0.045, -0.052, 1.305, -0.521, 0.122),
    key(1, 0.11, 1.235, -0.45, -66, 35, 19, 17, 2, 0.108, -0.048, 1.228, -0.443, 0.145),
  ],
  dead: [
    ready(0),
    key(0.24, 0.48, 0.609, -0.056, 47, -22, 1, 36, -5, 0.316, -0.327, 0.754, -0.554, 0.292),
    key(0.59, 0.488, 0.319, -0.313, 58, -14, 29, 52, -7, 0.438, -0.169, 0.501, -0.431, 0.361),
    key(1, 0.36, 0.101, -0.432, 46, -4, 33, 74, -8, 0.465, -0.298, 0.202, -0.713, 0.337),
  ],
}

export function pose(keys: Key[], t: number): Key {
  let k = 0
  while (k < keys.length - 2 && keys[k + 1][0] < t) k++
  const a = keys[max(0, k - 1)],
    b = keys[k],
    c = keys[k + 1],
    d = keys[min(keys.length - 1, k + 2)]
  const s = clamp((t - b[0]) / (c[0] - b[0]))
  return b.map((y, i) => {
    const lo = b[i] - a[i],
      mid = c[i] - b[i],
      hi = d[i] - c[i]
    // 单调的分段三次插值让预备和收势减速，又不丢失触点的峰值速度。
    const m0 = lo * mid > 0 ? (2 * lo * mid) / (lo + mid) : 0
    const m1 = mid * hi > 0 ? (2 * mid * hi) / (mid + hi) : 0
    return y + s * (m0 + s * (3 * mid - 2 * m0 - m1 + s * (m0 + m1 - 2 * mid)))
  }) as Key
}

export const bladeRoot = 0.108,
  bladeEnd = 1.105
export const thrustPhase = (action: string, t: number) =>
  action === 'shatter' ? smooth((t - 0.18) / 0.24) * (1 - smooth((t - 0.56) / 0.33)) : 0
type Arms = { R: T.Vector3; L: T.Vector3 }
const sides = ['R', 'L'] as const

// 骨骼渲染和纯模拟使用相同的肩腕约束。纯模拟不继承上一帧的手腕朝向。
export function guideGrip(impact: T.Vector3, blade: T.Vector3, arms: Arms, two: number, grips?: Arms, thrust = 0) {
  const axes = grips ?? { R: v(), L: v() }
  // 剑柄中心同时受双臂可达域限制。由剑轴反推手腕，避免直刺时剑柄穿过小臂。
  const wrists = { R: v(), L: v() }
  const poles = { R: v(0.76, -0.98, 0.68), L: v(-0.76, -0.98, 0.68) }
  for (const side of sides) {
    const shift = arms[side].clone().sub(impact).addScaledVector(poles[side], 0.198)
    // 双手贯腕直刺时前手托剑，后手压柄，给两只手腕保留错位和发力空间。
    if (thrust > 0) shift.lerp(side === 'R' ? v(0.19, -0.391, 0) : v(-0.356, 0.174, 0), thrust)
    shift.addScaledVector(blade, -shift.dot(blade))
    const lastAxis = axes[side]
    if (shift.lengthSq() < 1e-5) shift.copy(lastAxis).addScaledVector(blade, -lastAxis.dot(blade))
    if (shift.lengthSq() < 1e-5) shift.crossVectors(blade, Math.abs(blade.y) > 0.8 ? back : up)
    shift.normalize()
    lastAxis
      .lerp(shift, grips ? 0.65 : 1)
      .addScaledVector(blade, -lastAxis.dot(blade))
      .normalize()
    wrists[side].copy(lastAxis).multiplyScalar(0.067)
  }
  wrists.L.addScaledVector(blade, -0.097)
  // 当手臂与剑脊近共线时，略微收肘给腕部留出屈曲空间。
  const reaches = { R: 0.552, L: 0.552 }
  for (const side of sides) {
    const line = arms[side].clone().sub(impact).normalize()
    reaches[side] -= 0.038 * (1 - smooth(axes[side].dot(line) / 0.5))
  }
  // 交替约束在剑刃接触前完成，左手贴住柄尾，右手不偏离剑格。
  for (let k = 0; k < 3; k++)
    for (const side of sides) {
      const reach = impact.clone().add(wrists[side]).sub(arms[side])
      const d = reach.length()
      if (d > reaches[side]) impact.addScaledVector(reach, (reaches[side] / d - 1) * (side === 'L' ? two : 1))
    }
  return { wrists, poles }
}

// 本地坐标，-Z 指向目标。剑身判定线不含剑柄，也不带角色位移和悬空高度。
export function sampleBlade(action: string, t: number): { a: T.Vector3; b: T.Vector3 } {
  t = clamp(t || 0)
  const [, x, y, z, az, el, turn, bow, lean, sink, , ly, , , two] = moves[action]
    ? pose(moves[action], t)
    : ready(t)
  const hips = qr(bow * 0.15, turn * 0.33, lean * 0.18)
  const spine = hips.clone().multiply(qr(bow * 0.39, turn * 0.29, lean * 0.37))
  const chest = qr(bow, turn, lean)
  const center = v(-0.00072 * lean, 0.94 - sink, action === 'dead' ? 0.16 * t : -0.181 * thrustPhase(action, t))
    .add(v(0, 0.105).applyQuaternion(hips))
    .add(v(0, 0.135).applyQuaternion(spine))
  function shoulder(j: number) {
    const arm = chest.clone().multiply(qr(0, 0, max(0, (j === 1 ? y : ly) - 1.415) * j * 20))
    return v(j * 0.089, 0.21)
      .applyQuaternion(chest)
      .add(center)
      .add(v(j * 0.106, 0.005).applyQuaternion(arm))
  }
  const blade = direction(az, el)
  const impact = v(x, y, z)
  guideGrip(impact, blade, { R: shoulder(1), L: shoulder(-1) }, two, undefined, thrustPhase(action, t))
  return { a: impact.clone().addScaledVector(blade, bladeRoot), b: impact.addScaledVector(blade, bladeEnd) }
}
