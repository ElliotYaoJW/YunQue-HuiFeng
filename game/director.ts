import { P, V, PI, clamp } from './core'
import type { Journey } from './journey'
import type { PerspectiveCamera } from 'three'
const { sin } = Math
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))
export function rescueMotion(t: number) {
  const dash = smooth(t / 1.37),
    landing = smooth((t - 1.32) / 0.47),
    away = smooth((t - 4.36) / 2.19)
  return { dash, landing, away, at: P(-3.28 + 1.11 * dash, 293.4 + 4.85 * dash + away * 10.5) }
}
export function leapMotion(t: number) {
  const u = clamp((t - 0.84) / 3.72)
  return P(21 - 42 * u, 199, 2.52 + 3.27 * sin(u * PI))
}
// 所有镜头都取景于当前关卡。角色位置、场景灯光和物理特效继续逐帧更新。
export function direct(g: Journey, cam: PerspectiveCamera) {
  const clip = g.scene!,
    t = clip.age,
    u = clip.u,
    s = smooth(u)
  let fov = 48,
    focus = 12,
    blur = 1.6
  function aim(eye: V, target: V, angle = 48, aperture = 1.5, far?: number) {
    cam.position.copy(eye)
    cam.lookAt(target)
    fov = angle
    focus = far ?? eye.distanceTo(target) + 0.7
    blur = aperture
  }
  switch (clip.id) {
    case 'bridge':
      if (t < 3.5) aim(P(-4.07 + 1.31 * t, 1.4 + t * 0.84, 2.15 + t * 0.37), P(-0.7, 10 + t * 0.76, 1.51), 47)
      else aim(P(3.8 - 1.4 * s, 12.2 + 5 * s, 3.2 + 1.8 * s), P(0.4, 49, 5.9 + 1.95 * s), 52, 1.15)
      break
    case 'water': {
      const animal = leapMotion(t)
      const tilt = smooth((t - 0.6) / 1.44) - 0.57 * smooth((t - 3.3) / 1.3)
      aim(
        P(1.25 - 2.5 * s, 168.15 + 0.4 * s, 2.05 + 0.18 * tilt),
        P(animal.x * 0.18, 189, -4.3 + 4.87 * tilt),
        58,
        1.05,
        24
      )
      break
    }
    case 'forge':
      aim(P(-4.7 + 6.2 * s, 230.34 + 0.59 * s, 1.1 + 0.95 * s), P(0, 236, 1.82), 43 - 4 * s, 3.1)
      break
    case 'mount': {
      const h = g.pos
      aim(
        h.clone().add(new V(1.57 - 1.48 * s, 1.23 + 0.64 * s, -2.71 + 0.53 * s)),
        h.clone().add(new V(0, 1.04 + 0.29 * s, -0.32)),
        39,
        4.3
      )
      break
    }
    case 'shelter': {
      if (t < 2.43) {
        const j = t / 2.43,
          b = clamp(1 - Math.abs(t - 1.68) * 4)
        aim(P(2.53, 287.7 + 3.3 * j, 1.95 + 0.69 * j + 0.085 * b * sin(79 * t)), P(-1.15, 298, 2.48), 55, 2.4)
      } else {
        const j = smooth((t - 2.43) / 4.12)
        aim(
          P(-0.12 - 2.4 * j, 306.13 + 5.38 * j, 1.33 + 1.56 * j),
          P(-1.31 + 0.45 * j, 298.7 + 6.5 * j, 2.07),
          51 + 12 * j,
          1.6
        )
      }
      break
    }
    case 'guardian': {
      if (t < 2.68) aim(P(-8.92 + 3.42 * s, 342.7 - 1.1 * s, 6.52 - 1.94 * s), P(0.45, 347, 3.02), 37.8, 2.85)
      else {
        const k = smooth((t - 2.68) / 3.8)
        aim(P(-2 + 3.7 * k, 338.24 + 1.2 * k, 1.12 + k), P(0, 345.3, 2.64 + 0.43 * k), 48 - 5 * k, 3.7)
      }
      break
    }
    case 'release': {
      const b = g.boss!,
        loc = g.wrist(b),
        side = b.side === 1 ? -1 : 1
      const rel = (x: number, y: number, z: number) =>
        new V(x, y, z).applyAxisAngle(new V(0, 1, 0), b.yaw).add(loc)
      if (t < 1.49) aim(rel(side * (3.92 + 0.23 * t), 0.44, 0.26), rel(side * 0.71, -0.035, -0.64), 51, 2.7)
      else {
        const k = smooth((t - 1.49) / 3.06)
        aim(
          rel(side * (5.11 + 0.96 * k), 1.36 + 0.48 * k, -5.72 - 0.41 * k),
          rel(-side * 0.82, 0.71, -1.87),
          45,
          2.35
        )
      }
      break
    }
    case 'lift':
      aim(P(-7.5 + 5.9 * s, 381.7 + 2.5 * s, 1.94 + s * 1.26), P(-1 + s, 386 + 4.7 * s, 1.59 + s * 3.55), 50, 1.88)
      break
    case 'home':
      if (t < 3.2)
        aim(P(5.6 - 1.85 * s, 380.42 - 1.46 * s, 1.09 + 0.9 * s), P(0.05, 389.7, 3.23 + 1.6 * s), 53, 2.28)
      else aim(P(1.68 - 3 * s, 382.4 - 8.92 * s, 7.9 + 4.87 * s), P(0, 331, 6.78), 55 + 3.5 * s, 1.25)
      break
    case 'tea':
      aim(P(14.55 + 0.82 * s, 112.49 + 0.27 * s, 1.52 + 0.25 * s), P(16.49, 110.75, 1.03 + 0.12 * s), 42, 3.54)
      break
    case 'return':
      aim(P(3.36 - 1.02 * s, 48.42 + 1.19 * s, 1.23 + 0.61 * s), P(-1.77, 55, 1.28 - 0.56 * s), 48, 2.95)
      break
    case 'end':
      aim(P(-3.31 + 6 * s, 1.65 - 5.22 * s, 2.6 + 4.36 * s), P(0, 19.6 + 11.02 * s, 2.19 + 3.24 * s), 54, 1.32)
      break
  }
  cam.fov = fov + Math.max(0, 1.55 - cam.aspect) * 12
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  return { focus, blur }
}
export function actorPose(g: Journey) {
  const clip = g.scene!,
    t = clip.age
  let pos = g.pos.clone(),
    yaw = g.yaw,
    action = 'idle',
    age = 0,
    visible = true
  switch (clip.id) {
    case 'mount':
      yaw = 0.1
      action = 'win'
      age = clamp(t / 3.7)
      break
    case 'release': {
      const b = g.boss!,
        p = g.wrist(b),
        side = b.side === 1 ? -1 : 1
      const close = t >= 1.49
      pos
        .copy(
          new V(
            side * (close ? -0.64 : 1.69),
            0,
            close ? -3.07 + 0.47 * smooth((t - 1.49) / 2) : -1.17
          ).applyAxisAngle(new V(0, 1, 0), b.yaw)
        )
        .add(p)
      pos.y = 0
      yaw = b.yaw + PI - side * (close ? 0.14 : 0.98)
      action = close ? 'interact' : 'light2'
      age = close ? clamp((t - 1.46) / 3.64) : clamp(t / 1.46)
      break
    }
    case 'home':
      pos = P(0.45, 386.49)
      yaw = 0.58
      action = 'interact'
      age = clamp(t / 1.54)
      break
    case 'lift':
      pos = P(-5.25, 389.32)
      yaw = -0.23
      action = 'interact'
      age = (t * 0.78) % 1
      break
    case 'end':
      yaw = PI
      break
    case 'bridge':
      yaw = 0
      break
    default:
      visible = false
      break
  }
  return { visible, action, age, yaw, pos }
}
