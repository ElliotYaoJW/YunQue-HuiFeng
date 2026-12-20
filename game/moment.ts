import * as T from 'three'
import { Crescent } from './crescent'
import { V, P, PI, clamp } from './core'
import { sampleBlade } from './poses'
import type { World } from './render'
import type { createBeast } from './beast'
import type { Journey } from './journey'
const { sin } = Math
type Beast = Awaited<ReturnType<typeof createBeast>>
const blade = sampleBlade('shatter', 0.45).b
// 破甲演出使用游戏的原始骨架与护腕锚点；切镜期间停住玩法时钟，输入不穿透。
export class Moment {
  rays: Crescent
  heroLight = new T.PointLight(0xffdda2, 0, 7, 1.63)
  stage = new T.Group()
  beam = new T.DirectionalLight(0xffd9aa, 0)
  time = 0
  tip = new V()
  contact = new V()
  cached?: Beast
  active = false
  enabled = true
  triggered = false
  side = 1
  debris = false
  replay = false
  orbit = 0
  zoom = 1
  lift = 0
  sound = () => {}
  constructor(public w: World) {
    w.scene.add(this.stage, this.heroLight, this.beam, this.beam.target)
    this.rays = new Crescent(this.stage)
  }
  start(side: number, replay = false) {
    if ((!this.enabled && !replay) || this.active) return
    this.replay = replay
    this.orbit = this.lift = 0
    this.zoom = 1
    this.side = side
    this.time = 0
    this.active = true
    this.triggered = false
    this.debris = false
  }
  stop() {
    const w = this.w
    this.active = this.replay = false
    this.stage.visible = false
    this.heroLight.intensity = this.beam.intensity = 0
    if (this.cached) this.cached.root.scale.setScalar(1)
    w.hero.root.rotation.x = 0
    for (const layer of w.fx.marks.values()) layer.visible = true
    for (const layer of w.fx.rings.values()) layer.visible = true
    this.cached = undefined
    w.fx.root.visible = true
    w.fx.reset()
    w.hero.root.scale.setScalar(1)
  }
  draw(g: Journey, b: Beast, dt: number) {
    this.stage.visible = true
    this.cached = b
    const w = this.w,
      cam = w.cam,
      a = w.hero,
      F = w.fx
    this.time += dt
    const t = clamp(this.time / 1.18),
      u = clamp((t - 0.17) / 0.83)
    const mirror = this.side === 2
    // 三维演出为同一钟台的中心取景，以确保爪边没有立柱截断在两人之间。
    const az = 0.435,
      axis = new V(0, 1, 0),
      center = P(-1.56, 345.5)
    this.stage.rotation.y = 0
    this.rays.root.rotation.y = az
    w.city.update(dt * 0.34, g.time + t * 0.26, center, false, true)
    w.city.sun.intensity *= 0.48
    b.root.visible = true
    b.root.position.copy(center)
    b.root.rotation.set(0, PI + 0.21 + az, 0)
    b.root.scale.set(mirror ? -1 : 1, 1, 1)
    const pose = 0.86 + 0.14 * sin(u * PI * 0.93)
    const other = (g.boss?.broken || 0) & ~this.side
    b.update({
      action: 'stagger',
      t: 0.18,
      time: g.time * 0.07 + t * 0.7,
      dt: dt * 0.41,
      speed: 0,
      side: mirror ? 'right' : 'left',
      phase: other ? 2 : 1,
      broken: other | (u > 0.29 ? this.side : 0),
      cracked: this.side,
      flash: 0,
      shatter: pose,
    })
    b.root.updateMatrixWorld(true)
    const target = (mirror ? b.right : b.left).getWorldPosition(new V())
    this.contact.copy(target)
    const scale = 1.19
    a.root.scale.setScalar(scale)
    a.root.rotation.set(0, 0.12 + az, 0, 'YXZ')
    a.root.position.set(0, 0, 0)
    const pull = clamp((0.19 - t) / 0.19)
    const heroT = t < 0.19 ? 0.29 + 0.14 * (1 - pull) : 0.43 + 0.12 * u
    a.update({
      time: g.time + t,
      dt: Math.max(0.014, dt),
      speed: 0,
      action: 'shatter',
      t: heroT,
      power: 3,
      bell: g.f.bell,
      tassel: g.f.shade,
    })
    a.root.updateMatrixWorld(true)
    const yaw = 0.12 + az
    a.root.rotation.x = clamp(
      Math.asin(clamp((target.y - 0.012) / (scale * Math.hypot(blade.y, blade.z)), -1, 1)) -
        Math.atan2(blade.y, -blade.z),
      -0.09,
      0.1
    )
    a.root.updateMatrixWorld(true)
    const alignment =
      t >= 0.19
        ? a.tip.getWorldPosition(new V())
        : blade
            .clone()
            .multiplyScalar(scale)
            .applyAxisAngle(new V(1, 0, 0), a.root.rotation.x)
            .applyAxisAngle(axis, yaw)
    a.root.position.copy(target).sub(alignment)
    a.root.position.y = 0.012
    a.root.position.z += pull * pull * 0.63
    a.root.updateMatrixWorld(true)
    a.tip.getWorldPosition(this.tip)
    target.y = this.tip.y
    a.root.updateMatrixWorld(true)
    w.soles(a.feet, true)
    w.shadow.position.copy(a.root.position)
    w.shadow.position.y = 0.042
    w.shadow.scale.set(2.6, 4.42, 1)
    const m = g.boss && w.skins.get(g.boss)
    if (m) {
      m.shadow.position.copy(center)
      m.shadow.position.y = 0.033
    }
    const k = clamp(1 - Math.abs(u - 0.18) * 1.25)
    const point = target.clone()
    point.x += 0.07
    point.y -= 0.018
    this.heroLight.position.copy(point)
    this.heroLight.position.y += 0.17
    this.heroLight.position.z += 0.53
    this.heroLight.intensity = u > 0 ? 1.6 + 5 * (1 - u) : 0
    this.beam.position.copy(target).add(new V(-4, 2, 2))
    this.beam.target.position.copy(target)
    this.beam.intensity = 2.53
    w.rim.position.copy(target).add(new V(-5, 3, -1))
    w.rim.target.position.copy(target)
    w.rim.intensity = 1.41
    w.echo.root.visible = false
    F.root.visible = true
    if (!this.triggered) {
      this.triggered = true
      F.reset()
      for (const layer of F.marks.values()) layer.visible = false
      for (const layer of F.rings.values()) layer.visible = false
    }
    if (!this.debris && u > 0 && !this.replay) {
      this.debris = true
      this.sound()
      F.orb(point, 0xffb54a, 1.61, 0.62)
      F.orb(point, 0xfff8cc, 1.23, 0.48, true)
      F.spray(point, 0xffdda4, 83, 5, new V(0.62, 0.1, -0.12))
      ;(w.city as any).impact?.(point, 1.35)
    }
    this.rays.pose(point, u, t, F.flare)
    const shake = F.shake && u > 0 ? 0.026 * Math.exp(-u * 7) * sin(t * 108) : 0
    const aim = target.clone().add(new V(-0.41, 1.65 - target.y - 0.052 * u, 0.27).applyAxisAngle(axis, az))
    const pitch = -0.29 - 0.15 * u
    const distance = this.zoom * Math.max(1, 1.62 / cam.aspect)
    cam.position
      .copy(aim)
      .add(
        new V(5.19 - u * 0.38, pitch + this.lift, 2.56 - u * 0.31)
          .multiplyScalar(distance)
          .applyAxisAngle(axis, az + this.orbit)
      )
    cam.position.y = Math.max(0.25, cam.position.y)
    cam.fov = 46 - 1.45 * t
    cam.updateProjectionMatrix()
    cam.lookAt(aim)
    cam.rotateZ(0.021 + shake)
    cam.updateMatrixWorld()
    F.update(g, dt * (0.21 + u * 0.3), cam, point, point, true)
    for (const layer of F.marks.values()) layer.visible = false
    for (const layer of F.rings.values()) layer.visible = false
    w.film.render(w.scene, cam, cam.position.distanceTo(target) + 1.25, 3.1, F.flare ? k : 0, false, 1)
    if (t >= 1 && !this.replay) {
      this.stop()
    }
  }
}
