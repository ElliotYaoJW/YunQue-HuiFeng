import { V, clamp, turn, type Enemy } from './core'
import type { Journey } from './journey'

// 固定 60 Hz 判定。渲染只借用两次判定之间的姿态，绝不把插值后的坐标写回战斗或存档。
// 跳转、切镜和顿帧直接用当前姿态，命中点与剑和护腕在同一帧停住。
const lerp = (a: number, b: number, w: number) => a + (b - a) * w
type OpponentFrame = {
  pos: V
  yaw: number
  state: string
  height: number
  timer: number
  view: Enemy
}
export class Between {
  private before?: Journey
  private at = new V()
  private body = { pos: new V(), yaw: 0, speed: 0, t: 0, air: 0, turnAhead: 0 }
  private oldYaw = 0
  private oldLead = 0
  private oldSpeed = 0
  private oldT = 0
  private oldAir = 0
  private action = ''
  private weight = 1
  private previous = new WeakMap<Enemy, OpponentFrame>()
  capture(g: Journey) {
    this.before = undefined
    if (g.scene || g.freeze > 0 || g.pendingTravel) return
    this.before = g
    this.at.copy(g.pos)
    this.oldYaw = g.yaw
    this.oldLead = g.turnAhead
    this.oldSpeed = g.speed
    this.action = g.action
    this.oldT = g.t
    this.oldAir = g.air
    for (const e of g.enemies) {
      let frame = this.previous.get(e)
      if (!frame) {
        // 只给模型传递同一敌人的只读投影。锁定、受击和清场仍使用原来的身份。
        const view = Object.create(e) as Enemy
        view.pos = new V()
        frame = { pos: new V(), yaw: 0, state: '', height: 0, timer: 0, view }
        this.previous.set(e, frame)
      }
      frame.pos.copy(e.pos)
      frame.yaw = e.yaw
      frame.height = e.height
      frame.state = e.state
      frame.timer = e.timer
    }
  }
  player(g: Journey, alpha: number) {
    const live =
      this.before === g &&
      !g.scene &&
      g.freeze <= 0 &&
      !g.pendingTravel &&
      this.at.distanceToSquared(g.pos) < 1
    this.weight = live ? clamp(alpha) : 1
    const w = this.weight
    if (w === 1) return g
    const out = this.body
    out.pos.lerpVectors(this.at, g.pos, w)
    out.yaw = turn(this.oldYaw, g.yaw, w)
    out.turnAhead = lerp(this.oldLead, g.turnAhead, w)
    out.air = lerp(this.oldAir, g.air, w)
    out.speed = g.standing ? lerp(this.oldSpeed, g.speed, w) : g.speed
    out.t = g.action === this.action && g.t >= this.oldT ? lerp(this.oldT, g.t, w) : g.t
    return out
  }
  opponent(e: Enemy) {
    const w = this.weight,
      prev = this.previous.get(e)
    if (w === 1 || !prev || !e.alive || e.stop > 0 || prev.pos.distanceToSquared(e.pos) > 1) return e
    const out = prev.view
    out.pos.lerpVectors(prev.pos, e.pos, w)
    out.yaw = turn(prev.yaw, e.yaw, w)
    out.height = lerp(prev.height, e.height, w)
    out.timer = e.state === prev.state && e.timer >= prev.timer ? lerp(prev.timer, e.timer, w) : e.timer
    return out
  }
}
