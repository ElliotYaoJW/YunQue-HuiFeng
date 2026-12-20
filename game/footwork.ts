import { PI, clamp, type V } from './core'
const { abs, sin, cos, max, pow } = Math
const rad = PI / 180
const pulse = (t: number, a: number, b: number) => sin(PI * clamp((t - a) / (b - a)))
const cuts = ['light1', 'light2', 'light3', 'heavy', 'riposte', 'counter', 'launch', 'sweep', 'slam']

// 战斗的位移由判定层推进。用相同的动作进度为支撑脚安排蹬地和收步，
// 腕与剑尖仍由招式轨迹求解，收脚不能改变命中帧。
export function footwork(action: string, t: number, sign: number, goal: V, pole: V, dx = 0, dz = -1) {
  let pitch = 0,
    yaw = 0,
    lift = 0
  if (action === 'dodge') {
    const side = abs(dx) > 0.48
    const lead = (side ? Math.sign(dx) : dz > 0.12 ? -1 : 1) === sign
    const takeoff = pulse(t, 0.02, 0.83),
      hang = pulse(t, 0.065, 0.836)
    const extension = pulse(t, 0.065, 0.94)
    const flex = pow(hang, 1.25)
    const step = (lead ? 0.246 : -0.231) * extension
    // 向侧面滑步时，先送出靠位移一侧的腿，跟腿屈膝收回。后撤改用脚尖接地。
    goal.x += step * dx + 0.035 * sign * flex
    const stretch = dz * step + (lead ? -0.117 : 0.174) * hang
    goal.z += (stretch - goal.z) * takeoff
    lift = lead ? 0.139 * pulse(t, 0.043, 0.702) : 0.171 * pulse(t, 0.159, 0.846)
    pitch = lead ? 14 * pulse(t, 0.29, 0.78) - 18 * pulse(t, 0.03, 0.333) : -34 * hang
    yaw = -dx * (lead ? 26 : 9) * takeoff
    pole.x += dx * 0.41 * extension
    if (!side && dz > 0) pitch -= 9 * flex
  } else if (cuts.includes(action)) {
    const inSwing = action === 'light2' ? sign < 0 : sign > 0
    const weight = action === 'light3' || action === 'heavy' || action === 'counter' ? 1 : 0.75
    const point = pulse(t, 0.113, 0.422)
    const follow = pulse(t, 0.531, 0.883)
    lift = (inSwing ? 0.095 * point + 0.031 * follow : 0.016 * point + 0.11 * follow) * weight
    pitch = inSwing
      ? weight * (-17 * pulse(t, 0.1, 0.305) + 11 * point - 8 * follow)
      : weight * (-23 * pulse(t, 0.14, 0.681) + 8 * follow)
    yaw = sign * (inSwing ? -9 : 19) * pulse(t, 0.09, 0.827)
    goal.z += weight * (inSwing ? -0.051 * point : 0.064 * pulse(t, 0.162, 0.635))
  } else if (action === 'hit') {
    const rock = pulse(t, 0.08, 0.66)
    goal.z += sign * 0.107 * rock
    lift = (sign < 0 ? 0.042 : 0.086) * rock
    pitch = sign * 14 * rock
  } else return null
  goal.y = 0.105 * cos(pitch * rad) + max(-0.193 * sin(pitch * rad), 0.063 * sin(pitch * rad)) + lift
  return { pitch, yaw }
}
