import {
  V,
  P,
  footprint,
  clamp,
  dist,
  face,
  fwd,
  turn,
  delta,
  PI,
  acts,
  attack,
  Enemy,
  worldMove,
  floor,
  bounds,
  columns,
  circleRadius,
  type Input,
  type Shot,
  type Ring,
  type Effect,
  type Save,
  type Kind,
} from './core'
import type { Lesson } from './lesson'
import { sampleBlade } from './poses'
const up = new V(0, 1, 0)
const knockable = ['kite', 'lantern', 'shade']
export const tells: Record<string, string> = {
  pounce: '扑袭',
  sweep: '横扫',
  crush: '坠山',
  wave: '鸣钟',
  fire: '流火',
}
export class Combat {
  arm = 0
  blockedFor = 0
  lastAttack = 'light3'
  counterStep = P()
  counterOrigin = P()
  drop = false
  trainingFail = () => {}
  onGuard = () => {}
  onStep = () => {}
  pos = P()
  lastPos = P()
  yaw = 0
  camYaw = 0
  move = new V()
  speed = 0
  air = 0
  vertical = 0
  health = 100
  meds = 2
  power = 0
  action = 'idle'
  age = 0
  length = 1
  hitIndex = 0
  hold = 0
  charged = false
  freeze = 0
  inv = 0
  ward = 0
  dodgeCd = 0
  streak = 0
  comboTime = 0
  link = 0
  linkT = 0
  haste = false
  gaitSpeed = 0
  turnAhead = 0
  private steering = 0
  travel = new V()
  dodgeDir = new V()
  origin = P()
  focus?: Enemy
  auto?: Enemy
  counter?: Enemy
  counterT = 0
  parryT = 0
  parryWon = 0
  perfect = false
  launchT = 0
  queued?: Input
  queueTime = 0
  pressed = false
  guided = false
  enemies: Enemy[] = []
  shots: Shot[] = []
  rings: Ring[] = []
  seq = 0
  time = 0
  minD = -5.4
  maxD = 401
  limit = Infinity
  boss?: Enemy
  colHit = 0
  eventLock = 0
  dead = false
  lesson?: Lesson
  spent = false
  training = 0
  saved: Save
  special = false
  emit: (e: Effect) => void
  onInteract = () => {}
  onDead = () => {}
  onBossCut = () => {}
  onTrain = () => {}
  constructor(data: Save, emit: (e: Effect) => void) {
    this.saved = data
    this.emit = emit
    this.pos = P(data.x, data.d, floor(data.x, data.d))
    this.power = data.power
    this.meds = this.capacity
  }
  get counterTarget() {
    // 完美闪避只在能真正到达对手时显示换位。远处的钟波仍能触发无伤闪避。
    const e = this.counter
    return this.counterT > 0 &&
      e?.alive &&
      e.state !== 'bow' &&
      dist(this.pos, e.pos) < 4.7 + e.radius &&
      !this.block(this.pos, e.pos)
      ? e
      : undefined
  }
  get capacity() {
    return this.saved.flags.boat ? 3 : 2
  }
  get window() {
    return this.saved.mode === 'story' ? 1.45 : this.saved.mode === 'master' ? 0.83 : 1
  }
  get t() {
    return this.action === 'charge' ? clamp(this.age / 0.64) : clamp(this.age / this.length)
  }
  get standing() {
    return this.action === 'idle' || this.action === 'run'
  }
  get difficulty() {
    return this.saved.mode === 'story' ? 0.61 : this.saved.mode === 'master' ? 1.32 : 1
  }
  get fighting() {
    return this.enemies.some((e) => e.alive)
  }
  get target() {
    return (this.focus?.alive ? this.focus : null) || this.closest(14, true)
  }
  // 游戏判定使用静止时前腕的局部中心。渲染层会将火星附着在动画中的腕甲骨节上。
  wrist(e: Enemy, side = e.side) {
    return new V(side === 1 ? -0.98 : 0.98, 1.02, -1.68).applyAxisAngle(up, e.yaw).add(e.pos)
  }
  aimPoint(e: Enemy) {
    if (e.kind !== 'boss' || dist(this.pos, e.pos) > 8.6) return e.pos
    return this.wrist(e, e.phase === 2 || e.broken ? e.side : this.arm || this.nearArm(e))
  }
  nearArm(e: Enemy) {
    return (this.pos.x - e.pos.x) * Math.cos(e.yaw) - (this.pos.z - e.pos.z) * Math.sin(e.yaw) > 0 ? 2 : 1
  }
  cycle() {
    const list = this.enemies.filter(
      (e) => e.alive && dist(e.pos, this.pos) < 25 && !this.block(this.pos, e.pos)
    )
    if (!list.length) return
    if (this.boss?.kind === 'boss' && this.boss.alive) {
      const b = (this.focus = this.boss)
      this.arm = b.phase === 2 || b.broken ? b.side : 3 - (this.arm || this.nearArm(b))
      this.show(
        '锁定' + (this.arm === 1 ? '左' : '右') + '腕',
        b.phase === 1 ? '击中发光侧可额外削甲' : '切断最后的绳结',
        1.3
      )
    } else this.focus = list[(list.findIndex((e) => e === this.focus) + 1) % list.length]
    this.sound('tick')
  }
  show(text: string, sub = '', life = 3) {
    this.emit({ what: 'hint', text, sub, life })
  }
  sound(what: string, at?: V) {
    this.emit({ what, at })
  }
  start(a: string, len = acts[a] || 1) {
    this.action = a
    this.age = 0
    this.length = len
    this.hitIndex = 0
    this.speed = 0
    this.gaitSpeed = this.turnAhead = this.steering = 0
    if (a !== 'slam') this.drop = false
  }
  spawn(k: Kind, x: number, d: number, mul = 1) {
    const boost = this.saved.mode === 'master' ? 1.18 : this.saved.mode === 'story' ? 0.85 : 1
    const e = new Enemy(k, x, d, ++this.seq, mul * boost)
    e.yaw = face(e.pos, this.pos)
    if (k === 'boss') {
      e.life = e.max = 2 * Math.round(e.max / 2)
      e.armor = e.amax = Math.round(e.amax * boost)
    }
    e.cd = 0.4 + (e.idx % 3) * 0.36
    e.last = 'spawn'
    this.enemies.push(e)
    this.emit({ what: 'arrive', at: e.pos.clone(), source: e })
    if (k === 'boss' || k === 'smith' || k === 'shade') this.boss = e
    return e
  }
  closest(r = 5, camera = false, side = 0) {
    let best = Infinity,
      found: Enemy | undefined
    for (const e of this.enemies) {
      if (!e.alive) continue
      const d = dist(this.pos, e.pos) - e.radius
      if (d > r || Math.abs(this.pos.y - e.pos.y) > 3 || this.block(this.pos, e.pos)) continue
      const angle = Math.abs(delta(camera ? this.camYaw : this.yaw, face(this.pos, e.pos)))
      const score =
        d + angle * (camera ? 2 : 0.72) + (side && Math.sign(e.pos.x - this.pos.x) !== side ? 3 : 0)
      if (score < best) {
        best = score
        found = e
      }
    }
    return found
  }
  addPower() {
    if (this.saved.flags.smith && this.power < 3) {
      this.power++
      if (this.power === 3) this.sound('ready')
    }
  }
  clear() {
    this.enemies = []
    this.boss = this.focus = this.auto = this.counter = undefined
    this.shots = []
    this.rings = []
    this.counterT = this.parryWon = 0
    this.freeze = 0
    this.queued = undefined
    this.special = this.pressed = this.perfect = this.spent = this.drop = this.charged = false
    this.arm = this.link = this.linkT = this.queueTime = this.launchT = this.hold = 0
    this.air =
      this.vertical =
      this.comboTime =
      this.streak =
      this.parryT =
      this.dodgeCd =
      this.ward =
      this.inv =
      this.blockedFor =
        0
    this.move.set(0, 0, 0)
    this.start('idle')
  }
  input(key: Input) {
    if (this.dead || this.eventLock > 0) return
    if (key === 'release') {
      this.pressed = false
      if (this.action === 'charge') {
        this.heavy(this.age >= 0.45)
      }
      return
    }
    if (this.saved.stage >= 7 && key !== 'use' && key !== 'dodge') return
    if (key === 'cycle') {
      this.cycle()
      return
    }
    if (key === 'lock') {
      this.arm = 0
      this.focus = this.focus ? undefined : this.closest(24, true)
      this.sound('tick')
      return
    }
    if (key === 'right') this.pressed = true
    if (key === 'use' && (this.standing || (this.action === 'interact' && this.t > 0.75))) {
      this.onInteract()
      return
    }
    if (key === 'left' && this.special) {
      this.onBossCut()
      return
    }
    if (this.special) return
    this.queued = key
    this.queueTime = this.standing ? 0.17 : 0.2
    this.consume()
  }
  heavy(charged: boolean) {
    this.charged = charged
    this.link = this.linkT = 0
    this.aim(charged ? 4.7 : 3.3)
    this.start('heavy', charged ? 0.71 : 0.66)
    this.emit({ what: 'swing', style: 'heavy' })
  }
  aim(max: number, override?: Enemy) {
    const valid = (e?: Enemy) =>
      !!e?.alive && dist(this.pos, e.pos) <= max + e.radius && !this.block(this.pos, e.pos)
    const a = valid(override) ? override : valid(this.focus) ? this.focus : this.closest(max, true)
    this.auto = a && dist(a.pos, this.pos) <= max + a.radius ? a : undefined
    if (this.auto) this.yaw = face(this.pos, this.aimPoint(this.auto))
    else if (this.move.lengthSq() > 0.01) this.yaw = Math.atan2(-this.move.x, -this.move.z)
    else this.yaw = this.camYaw
  }
  consume() {
    const k = this.queued
    if (!k || this.freeze > 0 || this.dead || this.eventLock > 0 || this.special) return
    const a = this.action,
      def = k === 'parry' || k === 'dodge'
    const canDef =
      def &&
      (a === 'charge' ||
        (a === 'hit' && this.t > 0.69) ||
        (attack[a] && a !== 'ult' && this.t > (['heavy', 'slam'].includes(a) ? 0.83 : 0.46)))
    const follow =
      (attack[a] && this.t >= 0.7 && a !== 'ult') ||
      (a === 'dodge' && this.age > 0.24) ||
      (a === 'parry' && this.parryWon > 0)
    if (!this.standing && !canDef && !follow) return
    if (k === 'dodge' && this.dodgeCd > 0) return
    this.queued = undefined
    if (k === 'dodge') {
      this.link = this.linkT = 0
      this.origin.copy(this.pos)
      this.dodgeDir.copy(this.move)
      if (this.move.lengthSq() < 0.01) this.dodgeDir.copy(fwd(this.yaw)).negate()
      if (!this.focus && this.move.lengthSq() > 0.01) this.yaw = Math.atan2(-this.move.x, -this.move.z)
      this.inv = 0.25 * this.window
      this.dodgeCd = 0.45
      this.perfect = false
      this.start('dodge')
      this.emit({ what: 'dash', at: this.pos.clone() })
      return
    }
    if (k === 'parry') {
      this.aim(7)
      this.parryT = 0.152 * this.window
      this.parryWon = 0
      this.start('parry')
      this.sound('draw')
      return
    }
    if (k === 'heal') {
      if (this.meds <= 0 || this.health >= 100) {
        this.show(this.meds ? '气血已满' : '药囊已空', '抵达下一处剑碑可补给', 1.3)
        return
      }
      this.start('heal')
      this.meds--
      this.health = Math.min(100, this.health + 48)
      this.sound('heal', this.pos.clone())
      return
    }
    if (k === 'ult') {
      if (!this.saved.flags.smith) {
        this.show('剑格未开', '在铸剑坊取得剑镡', 1.8)
        return
      }
      if (this.power < 3) {
        this.show('剑势未满', '三连末击、回锋、听刃或蓄斩命中积蓄剑势', 2.3)
        return
      }
      this.aim(5.7)
      if (!this.auto) {
        this.show('靠近对手再出剑', '剑势已经保留', 1.5)
        return
      }
      if (this.auto.state === 'bow' || this.auto.grace > 0) {
        this.show(this.auto.state === 'bow' ? '守兽正在换势' : '剑影尚未落地', '剑势已经保留', 1.15)
        return
      }
      this.power = 0
      this.saved.ultimates++
      this.inv = 1.67
      this.start('ult')
      this.emit({ what: 'ultimate', at: this.pos.clone(), dir: fwd(this.yaw) })
      return
    }
    if (k !== 'left' && k !== 'right') return
    const light = k === 'left',
      link = this.linkT > 0 ? this.link : 0,
      followTarget = light && this.counterTarget
    let next = ''
    if (!light && this.parryWon > 0) {
      next = 'riposte'
      this.parryWon = 0
    } else if (followTarget) {
      next = 'counter'
      this.counterT = 0
      this.inv = Math.max(0.44, this.inv)
      this.saved.counters++
      // 纵身越过敌人的肩线。若侧后方有立柱，收步在当前一侧，不穿过障碍。
      const e = followTarget,
        sign = this.nearArm(e) === 1 ? -1 : 1
      const offset = fwd(e.yaw - sign * (e.kind === 'boss' ? 1.17 : 2.03)).multiplyScalar(e.radius + 0.61)
      this.counterOrigin.copy(this.pos)
      this.counterStep.copy(e.pos).add(offset)
      if (this.block(this.pos, this.counterStep) || dist(this.pos, this.counterStep) > 5.7)
        this.counterStep.copy(this.pos).lerp(e.pos, 0.57)
    } else if (!light && !link && this.pos.y > 1.1 && this.pos.z < -131 && this.pos.z > -147) {
      next = 'slam'
      this.drop = true
      this.vertical = 2.8
      this.air = 0.24
      this.inv = 0.41
    } else if (this.air > 0.08 || this.launchT > 0) {
      next = light && !this.spent ? 'air' : 'slam'
      this.launchT = 0
      this.spent = true
    } else if (light) next = link === 1 ? 'light2' : link === 2 ? 'light3' : 'light1'
    else if (link) next = link === 1 ? 'sweep' : 'launch'
    else if (this.pressed) {
      this.start('charge', 1.25)
      this.aim(4.5)
      this.sound('charge')
      return
    } else {
      this.heavy(false)
      return
    }
    this.link = next === 'light1' || next === 'counter' ? 1 : next === 'light2' ? 2 : 0
    this.linkT = 0.78
    this.aim(next === 'counter' ? 5 : 3.65, next === 'counter' ? this.counter : undefined)
    if (next === 'air') {
      this.vertical = 5.9
      this.air = Math.max(0.15, this.air)
    }
    if (next === 'slam') {
      this.vertical = -5.8
    }
    this.start(next)
    this.emit({ what: 'swing', style: next })
    if (next === 'counter') this.emit({ what: 'echo', at: this.origin.clone(), dir: fwd(this.yaw) })
  }
  hurt(damage: number, source: Enemy | undefined, point: V, canParry = true, shot?: Shot) {
    if (this.special || this.dead || this.eventLock > 0 || this.action === 'ult') return
    const p = this.pos.clone()
    p.y += 1
    if (canParry && this.action === 'parry' && this.parryT > 0) {
      this.parryT = 0
      this.parryWon = 0.85
      this.inv = 0.39
      this.freeze = 0.067
      this.saved.parries++
      this.addPower()
      if (shot && source) {
        shot.back = true
        shot.age = 0
        shot.vel
          .copy(source.pos)
          .add(new V(0, 1, 0))
          .sub(shot.pos)
          .normalize()
          .multiplyScalar(21)
      } else if (source) {
        this.yaw = face(this.pos, source.pos)
        this.deal(source, 11, 34, 'parry', true)
        if (source.alive && source.state !== 'stagger' && source.state !== 'bow') {
          source.set('hit', 0.58)
          source.cd = 0.6
        }
      }
      this.emit({ what: 'guard', at: p, dir: fwd(this.yaw) })
      this.onGuard()
      return
    }
    if (source && this.action === 'dodge' && this.age <= 0.157 * this.window && !this.perfect) {
      this.counter = source
      this.counterT = 1.2
      this.perfect = true
      this.freeze = 0.035
      this.emit({ what: 'perfect', at: this.origin.clone() })
      this.onStep()
      return
    }
    if (this.inv > 0 || this.ward > 0) return
    if (source?.kind === 'post') {
      const deflect = !!shot
      this.show(
        deflect ? '流火临身再按 F' : '横扫近身，空格闪避',
        deflect ? '看清火球的距离，剑光划过时将它弹回。' : '精准闪避后，立刻按左键反击。',
        1.68
      )
    } else this.health = Math.max(0, this.health - Math.round(damage * this.difficulty))
    this.streak = 0
    this.link = 0
    this.ward = 0.64
    this.freeze = 0.049
    this.auto = undefined
    this.queued = undefined
    const dir = this.pos.clone().sub(point)
    dir.y = 0
    dir.normalize()
    this.emit({ what: 'pain', at: p, dir, amount: damage })
    if (this.health <= 0) {
      this.dead = true
      this.start('dead', 1.5)
      this.onDead()
      return
    }
    this.start('hit')
    this.dodgeDir.copy(dir)
  }
  block(a: V, b: V) {
    const d = b.clone().sub(a)
    d.y = 0
    const steps = Math.ceil(d.length() / 0.66)
    for (let i = 1; i < steps; i++) {
      const x = a.x + (d.x * i) / steps,
        z = a.z + (d.z * i) / steps
      const [lo, hi] = bounds(-z, x)
      if (x < lo - 0.1 || x > hi + 0.1) return true
    }
    return columns.some((c, i) => {
      const projection = clamp(c.clone().sub(a).dot(d) / Math.max(0.001, d.lengthSq()))
      return dist(a.clone().addScaledVector(d, projection), c) < circleRadius(i) * 0.93
    })
  }
  deal(e: Enemy, h: number, breakDmg: number, a: string, guard = false, point?: V) {
    if (!e.alive || this.dead || this.special) return
    const big = e.kind === 'boss',
      post = e.kind === 'post',
      prev = e.armor,
      armored = e.armor > 0,
      weak = big && e.state === 'stagger'
    const heavy = ['heavy', 'slam', 'counter', 'riposte', 'light3', 'ult'].includes(a)
    const dir = e.pos.clone().sub(this.pos)
    dir.y = 0
    dir.normalize()
    if (big && e.phase === 1 && e.broken === 0) e.side = this.arm || this.nearArm(e)
    e.impactSide = e.side
    if (e.kind === 'shade' && e.grace > 0) return
    let hpDamage = h,
      crack = false
    if (armored) {
      const back = Math.abs(delta(e.yaw, face(e.pos, this.pos))) > 1.55
      if (e.kind === 'smith' && back) breakDmg *= 1.65
      if (big && e.side === e.glow) breakDmg *= 1.32
      if (e.kind === 'smith' && !back && e.state === 'sweep' && e.timed < 0.52 && !heavy) breakDmg *= 0.56
      e.armor = Math.max(0, e.armor - Math.round(breakDmg))
      hpDamage = big ? 0 : h * (back ? 0.73 : 0.38)
      if (!e.armor) {
        crack = true
        e.set('stagger', big ? 3.2 : e.kind === 'smith' ? 2.05 : 1.1)
        if (big) {
          const first = !(e.broken & e.side)
          e.broken |= e.side
          this.show(first ? '腕甲已碎' : '守兽跪伏', '赤绳外露，连续出剑割断绳结', 2.25)
        }
      }
    } else if (big && !weak) hpDamage = 0
    if (big && e.exposed) hpDamage = h
    if (!guard) {
      if (a === 'launch' && (knockable.includes(e.kind) || (post && this.lesson?.item.key === 'air'))) {
        e.vY = 6.8
        e.height = 0.04
        this.launchT = 0.65
        this.spent = false
      }
      if (a === 'air' && e.height > 0.04) e.vY = 2.6
      if (a === 'slam') e.vY = -10
      const holdGround =
        e.kind === 'shade' && e.count > 0 && e.state !== 'hit' && e.timed > 0.21 && tells[e.state]
      if (
        !big &&
        (!post || this.lesson?.item.key === 'air') &&
        !holdGround &&
        e.state !== 'stagger' &&
        !armored &&
        e.kind !== 'smith' &&
        (!tells[e.state] || e.timed < 0.5 || heavy || e.height > 0)
      ) {
        e.set('hit', a === 'launch' ? 0.8 : heavy ? 0.42 : 0.24)
      }
      if (e.kind === 'shade' && e.height < 0.1 && ++e.evade % 3 === 0 && e.life > h + 5) {
        e.knock.copy(fwd(e.yaw + (e.evade % 2 ? 1 : -1) * 2.08)).multiplyScalar(17)
        e.grace = 0.39
        e.set('dodge', 0.34)
        e.cd = 0.08
        this.emit({ what: 'dash', at: e.pos.clone() })
      }
      if (!big && !post && e.kind !== 'smith' && e.state !== 'dodge')
        e.knock.copy(dir).multiplyScalar(heavy ? 4.4 : 1.35)
      this.streak++
      this.saved.best = Math.max(this.saved.best, this.streak)
      this.comboTime = 2.45
    }
    const floorHP = big && e.phase === 1 ? e.max / 2 : 0
    if (post) this.lesson?.hit(this, e, a, Math.round(hpDamage), prev - e.armor, crack)
    else e.life = Math.max(floorHP, e.life - Math.round(hpDamage))
    e.flash = 0.13
    const style = crack ? 'break' : armored ? 'armor' : heavy ? 'heavy' : 'light'
    const amount = Math.round(armored ? prev - e.armor : hpDamage)
    let at = e.pos.clone().addScaledVector(dir, -e.radius * 0.6)
    at.y += e.height + (big ? 1.24 : e.kind === 'smith' ? 1.45 : 1)
    if (point && !big) at = point
    if (!guard || crack) this.emit({ what: 'contact', source: e, at, style, dir, amount, text: a })
    const hold = a === 'ult' ? (this.hitIndex === 3 ? 0.116 : 0) : crack ? 0.099 : heavy ? 0.066 : 0.033
    this.freeze = Math.max(this.freeze, hold)
    if (big && e.life === e.max / 2 && e.phase === 1) {
      e.broken |= e.side
      e.phase = 2
      e.glow = e.side = e.side === 1 ? 2 : 1
      e.amax = Math.round(e.amax * 1.23)
      e.armor = e.amax
      e.count = 0
      e.set('bow', 2.35)
      e.cd = 0.35
      e.exposed = false
      this.arm = e.side
      this.counterT = this.parryWon = 0
      this.inv = 2.32
      this.rings = []
      this.shots = []
      this.emit({
        what: 'phase',
        text: '贰 · 断索',
        sub: '听第二声再反击。压顶落空时，赤绳短暂露出。',
        at: e.pos.clone(),
      })
    } else if (e.life <= 0) {
      this.shots = this.shots.filter((s) => s.owner !== e)
      if (big) {
        e.broken = 3
        this.special = true
        e.set('bow', 1.5)
        this.rings = []
        this.queued = undefined
        this.health = Math.max(1, this.health)
        this.action = 'idle'
        this.link = this.linkT = this.parryWon = this.counterT = 0
        this.pressed = false
        this.emit({
          what: 'phase',
          text: '最后一剑',
          sub: '靠近前爪，亲手斩断最后一股绳芯。',
          at: e.pos.clone(),
        })
      } else {
        e.alive = false
        e.set('dead', 1)
        this.saved.kills++
        this.emit({ what: 'defeat', source: e, at, dir })
        if (this.focus === e) this.focus = undefined
      }
    }
  }
  strike(a: string) {
    const [damage, armor, radius, angle] = attack[a]
    let hit = false
    const multi = a === 'ult',
      fin = multi && this.hitIndex === 3,
      force = fin ? 2.1 : this.drop ? 1.74 : a === 'heavy' && this.charged ? 2 : 1
    if (!multi) this.lastAttack = a
    // 命中帧与骨架共用动作表。以五段剑路扫过目标胶囊，刀光边缘沿用剑气的有效范围。
    // 此处不读取上一渲染帧，30、60、120 Hz 下的命中结果取决于同一条时间轴。
    const trace = multi
      ? []
      : [0.286, 0.34, 0.382, 0.42, 0.455, 0.49, 0.538].map((t) => {
          const sample = sampleBlade(a, t)
          for (const p of [sample.a, sample.b]) {
            p.applyAxisAngle(up, this.yaw).add(this.pos)
            p.y += this.air
          }
          return sample
        })
    for (const e of this.enemies) {
      if (!e.alive || e.state === 'bow' || e.grace > 0 || this.special) continue
      const d = dist(this.pos, e.pos),
        err = Math.abs(delta(this.yaw, face(this.pos, e.pos)))
      const near = d - e.radius
      if (
        near > radius + (this.drop ? 0.8 : 0) ||
        Math.abs(e.pos.y - this.pos.y) > 2.3 ||
        this.block(this.pos, e.pos)
      )
        continue
      let closest = Infinity,
        point: V | undefined
      const low = e.pos.y + e.height + 0.2,
        high = low + (e.kind === 'boss' ? 3 : e.kind === 'smith' ? 2.35 : 1.82)
      for (const blade of trace) {
        const v = blade.b.clone().sub(blade.a)
        v.y = 0
        const t = clamp(e.pos.clone().sub(blade.a).dot(v) / Math.max(0.001, v.lengthSq()))
        const p = blade.a.clone().lerp(blade.b, t),
          gap = Math.hypot(dist(e.pos, p), p.y - clamp(p.y, low, high))
        if (gap < closest) {
          closest = gap
          point = p
        }
      }
      const contact = closest < e.radius + 0.23
      if (!contact && err > angle + Math.atan2(e.radius, Math.max(0.6, d))) continue
      hit = true
      this.deal(e, damage * force, armor * force, a, false, contact ? point : undefined)
    }
    if (hit && (a === 'counter' || a === 'light3' || (a === 'heavy' && this.charged))) this.addPower()
    if (!hit && !multi) this.sound('miss')
    this.emit({
      what: 'slash',
      at: this.pos.clone(),
      dir: fwd(this.yaw),
      style: a,
      amount: this.hitIndex,
      text: hit ? 'hit' : 'miss',
    })
  }
  stepHero(dt: number) {
    if (this.freeze > 0) {
      this.freeze = Math.max(0, this.freeze - dt)
      return
    }
    this.age += dt
    this.inv -= dt
    this.ward -= dt
    this.dodgeCd -= dt
    this.counterT -= dt
    this.parryT -= dt
    this.parryWon -= dt
    this.linkT -= dt
    this.launchT -= dt
    this.queueTime -= dt
    if (this.queueTime < 0) this.queued = undefined
    this.comboTime -= dt
    if (this.comboTime <= 0) this.streak = 0
    this.air += this.vertical * dt
    this.vertical -= 17 * dt
    if (this.air <= 0) {
      this.vertical = this.air = 0
      this.spent = false
    }
    if (this.dead) return
    if (this.focus && this.block(this.pos, this.focus.pos)) this.blockedFor += dt
    else this.blockedFor = 0
    if (this.focus && (!this.focus.alive || dist(this.focus.pos, this.pos) > 26 || this.blockedFor > 0.67)) {
      this.focus = undefined
      this.arm = 0
    }
    this.consume()
    const a = this.action,
      t = this.t
    let dir = new V(),
      speed = 0
    if (this.standing || a === 'charge') {
      const moving = this.move.lengthSq() > 0.01 && this.eventLock <= 0
      const combat = this.fighting
      const exploring = this.standing && !this.focus && !combat
      if (exploring) dir.copy(this.travel)
      if (moving) this.travel.copy(this.move)
      const want = this.focus
        ? face(this.pos, this.focus.pos)
        : moving
          ? Math.atan2(-this.travel.x, -this.travel.z)
          : this.yaw
      // 探索时大角度掉头先转肩换重心，小角度连续转弯则沿弧线行走。
      // 战斗保留立即侧移和后撤，不把人物强制转向锁定对象以外的方向。
      const bearing = delta(this.yaw, want)
      let curve = 1
      if (exploring && moving) {
        // 先转头再转身。限制角加速度，接近新方向时逐渐卸掉角速度。
        const limit = this.haste ? 11.3 : 10.45
        const angular = clamp(bearing * 17, -limit, limit)
        const change = dt * (this.haste ? 148 : 135)
        this.steering += clamp(angular - this.steering, -change, change)
        const step = this.steering * dt
        if (Math.abs(bearing) < 0.0001 || (Math.abs(step) >= Math.abs(bearing) && step * bearing >= 0)) {
          this.yaw += bearing
          this.steering = 0
        } else this.yaw += step
        const error = delta(this.yaw, want)
        const aligned = clamp(1 - Math.abs(error) / 2.5)
        curve = 0.028 + 0.972 * aligned * aligned * (3 - 2 * aligned)
        const stepYaw = this.yaw + error * (0.26 + 0.46 * (1 - aligned))
        this.travel.set(-Math.sin(stepYaw), 0, -Math.cos(stepYaw))
      } else {
        this.steering = 0
        this.yaw = turn(this.yaw, want, dt * 17)
      }
      const look = clamp(exploring ? 0.82 * bearing : 0, -1, 1)
      this.turnAhead += (look - this.turnAhead) * (1 - Math.exp(-dt * (Math.abs(look) < 0.68 ? 27 : 15)))
      const facing = this.focus ? this.travel.dot(fwd(this.yaw)) : 1
      const pace =
        a === 'charge'
          ? 1.84
          : (this.haste ? 5.28 : combat ? 4.12 : 1.62) * (facing > 0.75 ? 1 : facing > -0.25 ? 0.825 : 0.705)
      const accel = moving
        ? combat
          ? 32
          : this.haste
            ? 18
            : 11
        : combat
          ? 59
          : this.gaitSpeed > 2.1
            ? 38
            : 18
      this.gaitSpeed += clamp((moving ? pace : 0) - this.gaitSpeed, -dt * accel, dt * accel)
      if (this.gaitSpeed > 0.01) {
        speed = this.gaitSpeed * curve
        // 转身制动保留几帧原有动量，防止疾跑时一步之内倒着滑行。
        const braking = this.speed - dt * (this.haste ? 51 : 23)
        if (exploring && moving && braking > speed && dir.lengthSq() > 0.5) {
          speed = braking
          this.travel.lerp(dir, 0.91).normalize()
        }
        dir.copy(this.travel)
      }
      if (this.standing) this.action = speed > 0 ? 'run' : 'idle'
      if (a === 'charge' && this.age >= 0.45 && this.age - dt < 0.45) this.sound('keened')
      if (a === 'charge' && (this.age >= 1.2 || !this.pressed)) this.heavy(this.age >= 0.45)
    } else if (a === 'hit') {
      dir.copy(this.dodgeDir)
      speed = 4 * (1 - t)
    } else if (a === 'dodge') {
      speed = 10.3 * (1 - t * t)
      dir.copy(this.dodgeDir)
    } else if (attack[a]) {
      const u = a === 'ult',
        point = u ? [0.14, 0.4, 0.76][this.hitIndex] : this.hitIndex ? undefined : 0.42
      if (this.auto?.alive && t < 0.4)
        this.yaw = turn(this.yaw, face(this.pos, this.aimPoint(this.auto)), dt * 20)
      const gap = this.auto?.alive
        ? Math.max(
            0,
            dist(this.pos, this.auto.pos) - this.auto.radius - (this.auto.kind === 'boss' ? 1.08 : 0.64)
          )
        : 4
      if (a === 'counter' && t < 0.395 && this.auto?.alive) {
        const u = clamp(t / 0.335)
        const step = this.counterOrigin
          .clone()
          .lerp(this.counterStep, u * u * (3 - 2 * u))
          .sub(this.pos)
        worldMove(this.pos, step.x, step.z, this.minD, this.maxD, this.limit)
        this.yaw = face(this.pos, this.aimPoint(this.auto))
      } else if (t < 0.44 && !this.special) {
        dir = fwd(this.yaw)
        speed = Math.min(gap / dt, (attack[a][4] / (0.44 * this.length)) * (this.drop ? 2.66 : 1))
      }
      if (point !== undefined && t >= point) {
        this.hitIndex++
        this.strike(a)
      }
    }
    if (!this.standing && a !== 'charge' && t >= 1) this.start('idle')
    this.speed = this.standing || a === 'charge' ? speed : 0
    this.lastPos.copy(this.pos)
    worldMove(this.pos, dir.x * speed * dt, dir.z * speed * dt, this.minD, this.maxD, this.limit)
    if (this.standing || a === 'charge') this.speed = Math.min(this.speed, dist(this.lastPos, this.pos) / dt)
  }
  ring(center: V, source?: Enemy, delay = 0, training = false) {
    this.rings.push({
      center: center.clone(),
      r: 0.1,
      max: training ? 12 : 28,
      speed: training ? 5.6 : 9.3,
      passed: false,
      source,
      delay,
      training,
    })
  }
  stepEffects(dt: number) {
    for (const shot of this.shots) {
      shot.age += dt
      shot.pos.addScaledVector(shot.vel, dt)
      if (columns.some((p, i) => dist(p, shot.pos) < circleRadius(i))) {
        shot.age = 10
        this.sound('ember', shot.pos)
        continue
      }
      if (shot.back && shot.owner.alive && dist(shot.pos, shot.owner.pos) < 1.2) {
        this.deal(shot.owner, 75, 50, shot.owner.kind === 'post' ? 'reflect' : 'riposte')
        shot.age = 10
      } else if (
        !shot.back &&
        dist(this.pos, shot.pos) < 0.86 &&
        Math.abs(this.pos.y + 1 - shot.pos.y) < 1.6
      ) {
        this.hurt(12, shot.owner, shot.owner.pos, true, shot)
        if (!shot.back) shot.age = 10
      }
    }
    this.shots = this.shots.filter((s) => s.age < 4)
    for (const r of this.rings) {
      if (r.delay > 0) {
        r.delay -= dt
        continue
      }
      if (r.r === 0.1) this.sound('wave', r.center)
      const old = r.r
      r.r += dt * r.speed
      if (r.passed) continue
      const d = dist(r.center, this.pos)
      const cross =
        this.action === 'dodge' &&
        this.age < 0.24 * this.window &&
        Math.abs(dist(r.center, this.origin) - r.r) < 0.4
      if (cross || (d <= r.r + 0.36 && (d >= old - 0.8 || r.r < 0.5))) {
        r.passed = true
        if (r.training) {
          if (this.action === 'dodge' && this.age < 0.31 * this.window) {
            this.training++
            this.sound('guard', this.pos.clone())
            if (this.training === 2) this.onTrain()
          } else if (this.training >= 0) {
            this.training = -1
            this.trainingFail()
          }
        } else if (r.chime) {
          if (this.action === 'dodge' && this.age <= 0.225 * this.window) {
            this.sound('guard', this.pos.clone())
            this.show('穿波而过', '上廊的小钟还能练习双波。', 2)
          } else this.hurt(10, undefined, r.center, false)
        } else this.hurt(17, r.source, r.center, false)
      }
    }
    this.rings = this.rings.filter((r) => r.r < r.max)
  }
  think(e: Enemy, dt: number) {
    const big = e.kind === 'boss',
      smith = e.kind === 'smith',
      mage = e.kind === 'lantern',
      kite = e.kind === 'kite',
      shadow = e.kind === 'shade'
    e.flash = Math.max(0, e.flash - dt)
    e.grace = Math.max(0, e.grace - dt)
    if (e.stop > 0) {
      e.stop = Math.max(0, e.stop - dt)
      return
    }
    e.timer += dt
    if (!e.alive) {
      e.die += dt
      return
    }
    e.height = Math.max(0, e.height + e.vY * dt)
    e.vY = e.height > 0 ? e.vY - 17 * dt : 0
    const theta = face(e.pos, this.pos),
      gap = dist(e.pos, this.pos),
      reach = gap - e.radius
    const adjust = (dir: V, speed: number) => {
      worldMove(e.pos, dir.x * speed * dt, dir.z * speed * dt, this.minD, this.maxD, this.limit, false)
    }
    if (e.knock.lengthSq() > 0.01) {
      adjust(e.knock, 1)
      e.knock.multiplyScalar(Math.exp(-9 * dt))
    }
    if (this.dead || this.special || this.eventLock > 0) return
    if (e.kind === 'post' && this.lesson?.advance(this, e, dt)) return
    if (e.state === 'hit' || e.state === 'bow' || e.state === 'stagger' || e.state === 'dodge') {
      if (e.timed >= 1) {
        if (e.state === 'stagger' && (big || smith)) {
          e.armor = Math.round(e.amax * (big ? 0.38 : 0.63))
          e.exposed = false
        }
        e.set('idle')
        e.cd = Math.max(0.2, e.cd)
      }
      return
    }
    const advance = fwd(e.yaw)
    if (tells[e.state]) {
      const a = e.state,
        t = e.timed
      if (t < 0.42) e.yaw = turn(e.yaw, theta, dt * (big ? 3.4 : 6))
      if (a === 'pounce' && t > 0.36 && t < 0.68) {
        const fixed = e.wind / Math.max(0.1, e.duration * 0.32)
        const stop = e.radius + (big ? 1.05 : 0.45)
        adjust(advance, Math.min(fixed, Math.max(0, (gap - stop) / dt)))
        if (big && columns.slice(5).some((c) => dist(e.pos, c) < 2.38)) {
          this.sound('quake', e.pos.clone())
          e.set('hit', 1.52)
          e.cd = 0.5
          return
        }
      }
      if (t >= 0.65 && !e.hit) {
        e.hit = true
        const at = e.pos.clone(),
          dir = fwd(e.yaw)
        if (a === 'fire') {
          const vel = this.pos.clone().sub(at)
          vel.y += 0.12
          vel.normalize().multiplyScalar(8.6)
          this.shots.push({ pos: at.clone().add(new V(0, 1.08, 0)), vel, owner: e, age: 0, back: false })
          this.sound('fire', at)
        } else if (a === 'wave') {
          this.ring(at, e)
          if (e.phase === 2) this.ring(at, e, 0.9)
        } else {
          const area = a === 'crush',
            wide = a === 'sweep',
            { range, angle } = footprint(e)
          const canHit = (pos: V) =>
            dist(e.pos, pos) <= range && (area || Math.abs(delta(e.yaw, face(e.pos, pos))) < angle)
          const evaded = this.action === 'dodge' && this.age < 0.16 * this.window && canHit(this.origin)
          const reaches = canHit(this.pos)
          if ((reaches || evaded) && !this.block(e.pos, this.pos)) {
            this.hurt(area ? 28 : big ? 21 : smith ? 19 : shadow ? 15 : 13, e, e.pos, !area)
          }
          if (area && big && e.phase === 2 && (!reaches || evaded || this.inv > 0)) e.exposed = true
          if (area) this.sound('quake', at)
          this.emit({ what: 'enemyCut', source: e, at, dir, style: a })
          if (wide && big && e.phase === 2) this.ring(at, e, 0.64)
        }
      }
      if (t >= 1) {
        e.exposed = false
        e.last = a
        e.set('idle')
        e.cd = (big ? 0.62 : smith ? 0.61 : 0.78) + (e.idx % 3) * 0.13
        if (big && e.phase === 2) e.cd *= 0.69
      }
      return
    }
    e.cd -= dt
    e.yaw = turn(e.yaw, theta, dt * 7.6)
    const max = mage ? 13.8 : big ? 8.8 : smith ? 5 : kite ? 7 : 5.1
    const active = this.enemies.some((k) => k !== e && k.alive && tells[k.state] && k.state !== 'fire')
    const onScreen = Math.abs(delta(this.camYaw, face(this.pos, e.pos))) < 1.52 || gap < 2
    if (
      reach <= max &&
      this.action !== 'ult' &&
      e.cd <= 0 &&
      (mage ? onScreen : !active && (onScreen || e.cd < -1.1))
    ) {
      let action = 'pounce',
        n = e.count++
      if (mage) action = 'fire'
      else if (big)
        action = (
          e.phase === 1
            ? ['pounce', 'sweep', 'wave', 'pounce', 'crush']
            : ['wave', 'crush', 'pounce', 'sweep', 'wave', 'crush']
        )[n % (e.phase === 1 ? 5 : 6)]
      else if (smith) action = ['sweep', 'crush', 'pounce', 'crush'][n % 4]
      else if (shadow) {
        e.imitate = this.lastAttack
        action = ['heavy', 'slam'].includes(e.imitate) ? 'crush' : e.imitate === 'sweep' ? 'sweep' : 'pounce'
      } else if (!kite && n % 3 === 1) action = 'sweep'
      if ((action === 'sweep' && reach > 2.4) || (action === 'crush' && reach > 4.7)) action = 'pounce'
      let dur =
        action === 'wave'
          ? 1.66
          : action === 'crush'
            ? big && e.phase === 2
              ? 2.55
              : 1.69
            : big
              ? 1.36
              : shadow
                ? 0.99
                : smith
                  ? 1.26
                  : 1.16
      if (!n && e.kind === 'lion') dur = 1.5
      if (big && e.phase === 1 && !e.broken) e.glow = (n % 2) + 1
      if (this.saved.mode === 'story') dur *= 1.14
      if (this.saved.mode === 'master') dur *= 0.9
      e.wind = clamp(reach - 0.3, 0, big ? 9 : kite ? 7 : 5)
      e.set(action, dur)
      this.emit({ what: 'tell', source: e, at: e.pos.clone(), style: action })
    } else {
      const pace = big ? 3.75 : kite ? 4.7 : smith ? 2.65 : 3.42
      if (reach > (mage ? 7 : active ? 3.8 : 1.2)) {
        e.speed = pace
        adjust(fwd(theta), e.speed)
      } else if (mage && reach < 3.4) {
        e.speed = 2
        adjust(advance, -2)
      } else if (active || e.cd > 0.2) {
        e.speed = 1.25
        adjust(fwd(theta + ((e.idx % 2 ? 1 : -1) * PI) / 2), 1.25)
      } else e.speed = 0
      e.state = e.speed > 0.1 ? 'run' : 'idle'
    }
  }
  step(dt: number) {
    this.time += dt
    this.eventLock = Math.max(0, this.eventLock - dt)
    const stopped = this.freeze > 0
    this.stepHero(dt)
    if (!stopped) {
      for (const e of this.enemies) this.think(e, dt)
      if (!this.special && !this.dead) this.stepEffects(dt)
      this.enemies = this.enemies.filter((e) => e.die < 1.15)
    }
    // 只在活跃时挤开敌群，保留闪避穿身与反击换位。
    for (const e of this.enemies) {
      if (!e.alive || this.dead || this.special) continue
      const d = dist(e.pos, this.pos)
      // 守兽的鬃毛与前爪向前突出。正面要给出剑留空间，侧面和身后仍然可以贴身追击。
      const front = e.kind === 'boss' ? 0.5 + 0.5 * Math.cos(delta(e.yaw, face(e.pos, this.pos))) : 0
      const kneeling = e.state === 'stagger' || e.state === 'bow'
      const r = e.radius + 0.29 + front * (0.42 + 0.49 * front + (kneeling ? 0.522 : 0))
      if (d < r && this.action !== 'dodge' && this.action !== 'counter') {
        const offset = this.pos.clone().sub(e.pos)
        offset.y = 0
        if (d < 0.01) offset.z = 1
        offset.normalize().multiplyScalar(Math.min(0.23, r - d))
        worldMove(this.pos, offset.x, offset.z, this.minD, this.maxD, this.limit)
      }
      for (const o of this.enemies)
        if (o.idx < e.idx && o.alive) {
          const len = dist(o.pos, e.pos)
          if (len < o.radius + e.radius && len > 0.001) {
            const shift = e.pos
              .clone()
              .sub(o.pos)
              .multiplyScalar(Math.min(0.17, (o.radius + e.radius - len) * dt * 5) / len)
            worldMove(e.pos, shift.x, shift.z, this.minD, this.maxD, this.limit, false)
          }
        }
    }
  }
}
