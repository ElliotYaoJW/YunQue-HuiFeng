import { Combat } from './combat'
import { fresh, turn, V } from './core'

// 用与主线相同的方向输入、加速、制动和角速度进行折返，不读取或修改存档。
// 预览场地对应断云桥的平坦起点，脚底与地面刻度一起保留在世界坐标内。
export class Shuttle {
  private body = new Combat(fresh(), () => {})
  private direction = -1
  private waiting = 21
  private fraction = 0
  private previousPosition = new V()
  private previousSpeed = 0
  private previousYaw = 0
  private previousLook = 0
  position = new V()
  speed = 0
  yaw = 0
  turnAhead = 0
  fresh = true

  advance(dt: number) {
    const player = this.body
    this.fraction += dt * 60
    while (this.fraction >= 1) {
      this.fraction--
      this.previousPosition.copy(player.pos)
      this.previousSpeed = player.speed
      this.previousYaw = player.yaw
      this.previousLook = player.turnAhead
      if (this.direction < 0 && player.pos.z < -8.25) this.direction = 1
      if (this.direction > 0 && player.pos.z > -0.075) {
        this.direction = -1
        this.waiting = 43
      }
      player.haste = player.pos.z < (this.direction < 0 ? -2.38 : -2.83)
      if (this.waiting > 0) {
        player.move.set(0, 0, 0)
        this.waiting--
      } else {
        // 轻微修正横向位置，使每轮折返都在场地中央结束。
        player.move.set(-player.pos.x * 0.44, 0, this.direction).normalize()
      }
      player.stepHero(1 / 60)
    }
    const w = this.fraction
    this.position.lerpVectors(this.previousPosition, player.pos, w)
    this.yaw = turn(this.previousYaw, player.yaw, w)
    this.speed = this.previousSpeed + (player.speed - this.previousSpeed) * w
    this.turnAhead = this.previousLook + (player.turnAhead - this.previousLook) * w
  }
}
