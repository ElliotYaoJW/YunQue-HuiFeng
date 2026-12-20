import { floor, clamp } from './core'
import { qr, v } from './poses'
import type { Quaternion, Vector3 } from 'three'
const { sin, cos, atan, hypot, max, sqrt, PI } = Math
const RAD = PI / 180
export type Ground = (x: number, z: number) => number

// 地面高度转入角色空间。仅在斜坡与拱桥附近创建采样器。
export function footing(x: number, d: number, yaw: number): Ground | undefined {
  if (!((x < 0 && ((d > 76 && d < 96) || (d > 130 && d < 150))) || (d > 361 && d < 383))) return
  const c = cos(yaw),
    s = sin(yaw),
    y = floor(x, d)
  return (right, back) => floor(x + c * right + s * back, d + s * right - c * back) - y
}
export function steepness(ground?: Ground) {
  if (!ground) return 0
  return clamp(hypot(ground(0.5, 0) - ground(-0.5, 0), ground(0, 0.5) - ground(0, -0.5)) / 0.375)
}
export function fitSole(ground: Ground, goal: Vector3, pitch: number, yaw: number) {
  const { x, z } = goal
  const c = cos(yaw * RAD),
    s = sin(yaw * RAD)
  const sample = (r: number, f: number) => ground(x + c * r - s * f, z - s * r - c * f)
  const forward = atan((sample(0, 0.193) - sample(0, -0.063)) / 0.256)
  const right = atan(((sample(0.071, 0) - sample(-0.071, 0)) * cos(forward)) / 0.142)
  const rot = qr(-pitch - forward / RAD, yaw, right / RAD)
  // 先保留鞋底离地的高度。换算为顺坡角度后分别检验鞋跟与前掌，避免脚尖钻进台阶。
  const rise = max(
    0,
    goal.y - 0.105 * cos(pitch * RAD) - max(-0.193 * sin(pitch * RAD), 0.063 * sin(pitch * RAD))
  )
  const height = (heel: number) => {
    const q = v(0, -0.105, heel).applyQuaternion(rot)
    return ground(x + q.x, z + q.z) - q.y
  }
  goal.y = max(height(0.063), height(-0.193)) + rise
  return { rot, contact: 1 - clamp(rise / 0.085) }
}
export type LegPose = { side: string; goal: Vector3; pole: Vector3; rot: Quaternion; phase: number }
export function supportDrop(hip: Vector3, goal: Vector3, contact: number, reach = 0.815) {
  const d = hypot(goal.x - hip.x, goal.z - hip.z)
  return clamp(hip.y - goal.y - sqrt(max(0, reach ** 2 - d ** 2)), 0, 0.184) * contact
}
