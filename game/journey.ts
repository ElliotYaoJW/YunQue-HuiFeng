import { gates, planGates, stepGates, over } from './gates'
import { collideScenery, sites } from './landmarks'
import { Combat } from './combat'
import { Lesson, drills, type Drill } from './lesson'
import { Playback, type Reel } from './chronicle'
import type { Tale } from './guide'
import {
  type Save,
  type Effect,
  type Kind,
  P,
  V,
  pushOffset,
  archHeight,
  dist,
  face,
  fwd,
  clamp,
  chapterNames,
  columns,
} from './core'
type Wave = [Kind, number, number, number?][]
type Use = { name: string; at: V; run: () => void; r: number }
export { sites }
export const names = [
  '归城的信号',
  '听见剑鸣',
  '一街两径',
  '古井的倒影',
  '炉火照甲',
  '追过三重门',
  '解开它',
  '第三声',
  '山门又开',
]
export class Journey extends Combat {
  battleDepth = 0
  tracking?: Tale
  onLadder?: { gate: number; end: V }
  kiteAge = 100
  streamAge = 100
  grateAge = 100
  waterTime = 0
  get idleWater() {
    return this.s === 3 && !this.f.bridge && this.waterTime > 30
  }
  scene?: Playback
  sceneFinished = 0
  play(id: Reel, done = () => {}) {
    this.pressed = false
    this.queued = undefined
    this.speed = 0
    this.move.set(0, 0, 0)
    this.interact = undefined
    this.scene = new Playback(id, done)
    this.emit({ what: 'cut', text: id })
  }
  endScene() {
    const s = this.scene
    if (!s) return
    this.scene = undefined
    this.sceneFinished = this.time
    this.start('idle')
    this.eventLock = 0
    this.inv = Math.max(0.36, this.inv)
    s.done()
  }
  override input(k: Parameters<Combat['input']>[0]) {
    if (this.scene) {
      if (k === 'use' && this.scene.age > 0.26) this.endScene()
      return
    }
    if (this.complete) return
    if (this.lesson && k === 'use') {
      this.endDrill()
      return
    }
    super.input(k)
  }
  checkpoint: Save
  objective = ''
  extra = ''
  goal = P()
  options: Use[] = []
  interact?: Use
  zone = ''
  battle = ''
  battleAge = 0
  done = () => {}
  trial = false
  complete = false
  wait = 0
  cue = ''
  next = () => {}
  fail = 0
  reverseCrank = false
  rotating = [0, 0]
  rise = 0
  wind = 0
  cartD = 350
  cartSpeed = 0
  pushControl = 0
  bellY = 0
  endT = 0
  beams = [0, 0, 0]
  echoAge = 100
  pendingTravel = false
  get f() {
    return this.saved.flags
  }
  get s() {
    return this.saved.stage
  }
  get d() {
    return -this.pos.z
  }
  get restored() {
    return this.s === 8
  }
  get trainingRing() {
    return this.rings.some((r) => r.training)
  }
  get score() {
    return ['boat', 'bell', 'shade'].filter((k) => this.f[k]).length
  }
  constructor(save: Save, emit: (e: Effect) => void, trial = false) {
    super(structuredClone(save), emit)
    this.checkpoint = structuredClone(save)
    this.trial = trial
    this.rise = this.f.bridge ? 1 : 0
    this.cartD = this.f.push ? 386 : 350
    this.bellY = this.f.hoist ? 1 : 0
    const wheel = (n: number) => Number(!!this.f['rotA' + n]) + 2 * Number(!!this.f['rotB' + n])
    this.rotating = [this.f.head1 ? 2 : wheel(0), this.f.bridge ? 3 : wheel(1)]
    for (const [i, b] of gates.entries()) {
      if (this.f.mast || this.f['through' + i] || (this.s === 5 && this.d >= b.d + over - 0.1)) {
        this.f['through' + i] = true
        this.beams[i] = 3
      }
    }
    this.onInteract = () => this.activate()
    this.onStep = () =>
      this.counterTarget
        ? this.hintOnce('counter', '精准闪避 · 回锋', '剑影尚在，按左键换位反击。', 1.36)
        : this.hintOnce('evade', '精准闪避', '贴近对手闪避，可接左键回锋。', 1.35)
    this.onGuard = () => this.hintOnce('parry', '听刃成功', '立刻按右键反斩。', 1.4)
    this.trainingFail = () => this.show('钟波掠过了脚踝', '未能连闪。回到小钟旁可再次练习。', 3)
    this.onDead = () => this.emit({ what: 'death' })
    this.onTrain = () => {
      if (!this.f.bell) {
        this.f.bell = true
        this.show('余音未歇 · 铜铃', '一枚小铃系在发带上，随回锋而响。', 4)
        this.sound('reward', this.pos.clone())
        this.persist()
      }
    }
    this.onBossCut = () => {
      const e = this.boss
      if (!e || !this.special || this.wait > 0) return
      if (dist(e.pos, this.pos) > 4.65) {
        this.show('靠近守兽，再斩断最后一股绳芯', '', 1.6)
        return
      }
      this.yaw = face(this.pos, this.wrist(e))
      this.inv = 1.6
      this.play('release', () => {
        e.alive = false
        this.special = false
        this.battle = ''
        this.clear()
        if (this.trial) {
          this.finish()
          return
        }
        this.f.rescue = true
        this.mark(7, 0, 348)
        this.pos.set(0, 0, -347)
        this.camYaw = this.yaw = 0
        this.story('绳断了。', '守兽低下头，第一次没有伴着钟声站起来。推钟上楼吧。', 5)
      })
    }
    if (trial) {
      this.saved.stage = 6
      this.f.smith = this.f.tablet = true
      this.power = 3
      this.meds = 3
      this.pos.copy(P(0, 329))
      this.beginBoss()
    } else if (this.s === 8) this.camYaw = this.yaw = Math.PI
    this.plan()
  }
  story(text: string, sub: string, life = 4) {
    this.emit({ what: 'story', text, sub, life })
  }
  area(n: number) {
    this.emit({ what: 'region', text: chapterNames[n], sub: names[n], life: 3.2 })
  }
  after(sec: number, fn: () => void) {
    this.wait = sec
    this.next = fn
  }
  persist() {
    if (this.trial) return
    this.saved.power = this.power
    this.checkpoint = structuredClone(this.saved)
    this.emit({ what: 'save' })
  }
  mark(stage: number, x: number, d: number, fill = true) {
    const changed = this.saved.stage !== stage
    this.saved.stage = stage
    this.saved.x = x
    this.saved.d = d
    if (fill) {
      this.meds = this.capacity
      this.health = 100
    }
    if (changed) this.area(stage)
    this.persist()
  }
  finish() {
    this.complete = true
    this.emit({ what: 'complete' })
  }
  hintOnce(key: string, a: string, b = '', life = 4) {
    if (!this.f['hint_' + key]) {
      this.f['hint_' + key] = true
      this.show(a, b, life)
    }
  }
  fight(title: string, w: Wave, done: () => void) {
    // 从水院折回时，两批伏兵可能在同一个门洞相遇。上一场已倒下的模型交还池中，
    // 保留落叶、火星等独立的收尾效果，避免新一波借不到同类模型。
    this.enemies = this.enemies.filter((e) => e.alive)
    this.battle = title
    this.battleAge = 0
    this.done = done
    this.battleDepth = this.d
    w.forEach(([k, x, d, mul]) => this.spawn(k, x, d, mul))
    this.emit({ what: 'battle', text: title })
  }
  beginBoss() {
    this.shots = []
    this.rings = []
    this.minD = 325
    this.maxD = 361
    this.focus = undefined
    this.fight('鸣钟台 · 负钟兽', [['boss', 0, 347]], () => {})
    this.boss!.cd = 1.7
    this.arm = 0
    const brief = () => this.story('壹 · 裂甲', '破开前腕铜甲，趁跪伏斩断赤绳。双爪压顶时，闪出红圈。', 5)
    if (!this.trial && !this.f.reveal) {
      this.f.reveal = true
      this.persist()
      this.play('guardian', brief)
    } else brief()
  }
  option(name: string, at: V, run: () => void, r = 2.65) {
    this.options.push({ name, at, run, r })
  }
  activate() {
    const item = this.interact
    if (item && dist(item.at, this.pos) <= item.r + 0.18) {
      this.yaw = face(this.pos, item.at)
      this.start('interact', 0.49)
      this.sound('tick')
      this.interact = undefined
      item.run()
    } else if (!this.fighting) this.show('循金色菱标前行', this.extra, 1.8)
  }
  task(title: string, description: string, goal: V) {
    this.objective = title
    this.extra = description
    this.goal = goal
  }
  sideTasks() {
    if (this.s < 2 || this.s > 6 || (this.s === 6 && this.f.tablet) || this.battle) return
    if (this.s >= 4) {
      for (const item of drills) {
        if (item.key === 'iron' && !this.f.apprentice) continue
        this.option(item.label + ' · ' + item.subject, item.at, () => this.startDrill(item), 3.5)
      }
    }
    if (!this.f.boat) {
      const first = !this.f.grate1
      this.option(first ? '拨开水栅 · 纸船靠岸' : '放纸船入渡口', first ? sites.grate1 : sites.grate2, () => {
        this.grateAge = 0
        if (first) {
          this.f.grate1 = true
          this.show('纸船漂向北面的石阶', '沿街至第二处水栅，送它入渡口。', 4)
        } else {
          this.f.boat = true
          this.meds++
          this.show('纸船靠岸 · 药囊', '每次补给可携带三份疗伤药。', 4)
        }
        this.sound('reward', this.pos.clone())
        this.persist()
      })
    }
    if (!this.f.bell && !this.trainingRing)
      this.option('敲小钟 · 余音未歇', sites.bell, () => {
        this.rings = this.rings.filter((r) => !r.chime)
        this.echoAge = 0
        this.training = 0
        this.pos.copy(P(-11, 108, 6))
        this.camYaw = this.yaw = face(this.pos, sites.bell)
        this.ring(sites.bell, undefined, 1, true)
        this.ring(sites.bell, undefined, 1.96, true)
        this.show('听风试炼 · 连闪两次', '光环触脚时按空格，向旁侧闪。无伤，可重复。', 4.8)
      })
    if (this.f.smith && !this.f.shade)
      this.option(
        '邀战 · 旧友过招',
        sites.shade,
        () => {
          this.pos.copy(P(-24, 224))
          this.yaw = this.camYaw = 0
          this.mark(this.s, -23, 222)
          this.fight('旧友过招 · 剑影', [['shade', -24, 236]], () => {
            this.f.shade = true
            this.mark(this.s, -20, 228)
            this.show('旧友过招 · 银杏剑穗', '你认出了师父的收剑式。剑碑已解锁剑影练习。', 4)
          })
        },
        3.35
      )
    if (this.f.shade && this.s === 6 && !this.f.tablet)
      this.option('复练剑影', P(-6, 316), () => {
        this.mark(this.s, -5, 314, false)
        this.fight('剑碑 · 剑影练习', [['shade', -6, 321]], () => {
          this.health = 100
          this.meds = this.capacity
          this.show('过招结束', '疗伤已补足。')
        })
      })
    if (this.s === 6 && !this.f.tablet)
      this.option('循木梯返回银杏街', sites.shortcut, () => {
        this.f.ladder = true
        this.pos.copy(P(0, 66))
        this.camYaw = this.yaw = 0
        this.mark(this.s, 0, 66, false)
        this.show('近路已开', '在银杏树下的木梯前可直接回到剑碑。')
      })
    if (this.f.ladder)
      this.option('登梯返回剑碑', P(-4, 69), () => {
        this.pos.copy(P(-3, 312))
        this.camYaw = this.yaw = 0
        this.mark(this.s, -3, 312, false)
      })
  }
  startDrill(item: Drill) {
    this.battle = item.label
    this.battleAge = 0
    this.lesson = new Lesson(item, this)
    this.show('试剑 · ' + item.subject, '练习不损失气血，随时按 E 退出。', 2.6)
  }
  endDrill() {
    const m = this.lesson
    if (!m) return
    m.end(this)
    this.lesson = undefined
    this.battle = ''
    this.plan()
    this.show(
      '收剑 · ' + m.item.label,
      '命中 ' + m.hits + ' 次　累计伤害 ' + m.damage + '　气血、药囊与剑势已还原',
      3
    )
  }
  planDrill() {
    const m = this.lesson!
    this.minD = -m.item.at.z - 9
    this.maxD = -m.item.at.z + 6
    this.options = []
    this.interact = { at: this.pos, name: '收剑离场', run: () => this.endDrill(), r: 1 }
    this.task(m.item.label + ' · ' + m.item.subject, m.info, m.item.at)
  }
  plan() {
    this.options = []
    this.interact = undefined
    this.limit = Infinity
    this.minD = -5
    this.maxD = 401
    if (this.lesson) {
      this.planDrill()
      return
    }
    this.sideTasks()
    const d = this.d,
      x = this.pos.x,
      f = this.f
    this.zone =
      d < 24
        ? '断云桥'
        : d < 58
          ? '镇狮山门'
          : d < 78
            ? '银杏街口'
            : d < 148
              ? x < 0
                ? '听风廊'
                : '银杏长街'
              : d < 207
                ? '沉钟水院'
                : d < 246
                  ? x < -16
                    ? '剑影庭'
                    : '铸剑坊'
                  : d < 306
                    ? '望钟城墙'
                    : d < 324
                      ? '剑碑'
                      : d < 362
                        ? '鸣钟台'
                        : '归钟楼'
    if (this.s === 0) {
      this.maxD = 24
      this.task('回城寻钟', '沿桥向前，察看避难告示', sites.board)
      if (!f.board)
        this.option('读避难告示', sites.board, () => {
          f.board = true
          this.mark(0, 0, 9)
          this.play('bridge', () => {
            this.camYaw = this.yaw = 0
            this.story('两声撤，三声归。', '山门外的人等了一夜。去看看，第三声钟为何迟迟没响。', 4)
          })
        })
      else {
        this.task('穿过断云桥', '赤线缠住了纸鸢。靠近灯火，左键出剑。', P(0, 20))
        if (d > 12 && !this.battle)
          this.fight('桥上灯影', [['lantern', 1, 20, 0.76]], () => {
            this.kiteAge = 0
            this.f.kite = true
            this.sound('paperFlight', P(0, 20, 2.8))
            this.mark(1, 0, 22)
            this.show('纸鸢往山门飞了', '中键锁定敌人，配合方向按空格侧闪。', 4)
          })
      }
    } else if (this.s === 1) {
      this.maxD = 58
      this.task('击退镇门石狮', '侧闪扑击，剑影出现后按左键回锋', P(0, 45))
      if (d > 31 && !this.battle) {
        if (!f.lion1)
          this.fight('试锋 · 前扑', [['lion', 0, 43]], () => {
            f.lion1 = true
            this.mark(1, 0, 35, false)
            this.show('石壳下牵着赤绳', '按住右键再松开，蓄力击碎护甲。', 4)
          })
        else
          this.fight(
            '双门镇兽',
            [
              ['lion', -5, 51],
              ['kite', 6, 54],
            ],
            () => {
              this.mark(2, 0, 63)
              this.story('石狮朝城里低下了头。', '街口出现两条路。抄长街，或从左侧登高。', 4)
            }
          )
      }
    } else if (this.s === 2 || this.s === 3) {
      this.maxD = this.rise >= 0.96 ? 202 : 169.3
      if (this.s === 2) {
        this.task(
          '穿过银杏古街',
          '左上听风廊，右走长街。两路在水院会合。',
          d < 78 ? P(x < 0 ? -11 : 10, 83, x < 0 ? 1.87 : 0) : P(x < 0 ? -11 : 10, 151)
        )
      } else if (!f.bridge) {
        const h = f.head1 ? 1 : 0,
          k = h ? sites.head2 : sites.head1
        this.task('接通水院铜槽', h ? '转动东兽首，令水流向北' : '转动西兽首，接通向东的水道', k)
        const directions = ['西', '南', '东', '北']
        this.option(
          '转动兽首 · 当前朝' + directions[this.rotating[h]] + '　Shift + E 反向',
          k,
          () => {
            this.streamAge = this.waterTime = 0
            const n = (this.rotating[h] = (this.rotating[h] + (this.reverseCrank ? 3 : 1)) % 4)
            this.f['rotA' + h] = !!(n & 1)
            this.f['rotB' + h] = !!(n & 2)
            this.sound('gears', k)
            if (!h && n === 2) {
              f.head1 = true
              this.persist()
              this.show('西槽已通', '水流冲开了东面的把手。')
            } else if (h && n === 3) {
              f.bridge = true
              this.mark(3, 8, 163)
              this.play('water', () => {
                this.camYaw = this.yaw = face(this.pos, P(0, 168))
                this.sound('gears', sites.head1)
                this.story('浮桥升起来了。', '从对岸去铸剑坊，找能斩断赤绳的剑。', 4)
              })
            } else {
              this.persist()
              this.show('水流向' + directions[n] + '，从侧槽流走了', '顺转按 E，反转按 Shift + E。', 1.8)
            }
          },
          3.5
        )
      } else {
        this.task('追寻钟影', '走过浮桥，进入铸剑坊', P(0, 199))
        if (d > 185 && !this.battle)
          this.fight(
            '水院 · 飞纸流火',
            [
              ['kite', -6, 196],
              ['lantern', 4, 197],
              ['lion', 1, 199],
            ],
            () => {
              this.mark(4, 0, 198)
              this.show('剑鸣来自前方', '轻、轻、重可挑起轻敌，随后左追右落。', 4)
            }
          )
      }
    }
    if (this.s >= 2 && this.s <= 6 && !this.battle && !this.trainingRing && d >= 81 && d <= 145) {
      const w = x < 0,
        path = w ? 'west' : 'east'
      this.saved.west = w
      if (w && f.west1 && !f.chimes && !f.bell && d >= 96 && d < 107) {
        f.chimes = true
        this.echoAge = 0
        this.sound('breeze', sites.bell)
        this.rings.push({
          center: sites.bell.clone(),
          r: 0.1,
          max: 18.72,
          speed: 7.74,
          delay: 1.15,
          training: false,
          chime: true,
          passed: false,
        })
        this.show('听风廊 · 钟波将至', '看脚下金线，迎着它按空格闪避。', 3.27)
        this.persist()
      }
      if (w && d > 127.5 && d < 133) this.hintOnce('plunge', '听风廊 · 落斩', '靠近下坡，按右键从檐上劈落。', 3.5)
      if (!f[path + '1']) {
        this.fight(
          w ? '檐下风声' : '长街灯火',
          w
            ? [
                ['kite', -10, 101],
                ['kite', -14, 104],
              ]
            : [
                ['lion', 10, 103],
                ['lantern', 16, 105],
              ],
          () => {
            f[path + '1'] = true
            this.persist()
            this.show(
              w ? '小钟可以练习双波' : '路边有一只搁浅的纸船',
              w ? '去金色小钟旁按 E。' : '下街两处水栅可接通渡口。',
              3.8
            )
          }
        )
        this.show(w ? '纸鸢俯冲后，上挑接追击' : '火弹将至时按 F · 听刃', '也可横移躲开，靠近后出剑。', 4)
      } else if (!f[path + '2'] && d > 119) {
        this.fight(
          w ? '檐上断线' : '戏台前的伏击',
          w
            ? [
                ['kite', -9, 132],
                ['lion', -15, 136],
              ]
            : [
                ['lantern', 6, 137],
                ['kite', 12, 130],
                ['lion', 14, 139],
              ],
          () => {
            f[path + '2'] = true
            this.persist()
            this.show('两路尽头是水院', '可以回访另一条路，也可继续向前。')
          }
        )
      }
      if (this.battle) this.limit = 18.3
    }
    if (this.s === 2 && !this.battle && d >= 148) {
      this.mark(3, 0, 153)
      this.story('沉钟水院', '先引西水向东，再引东水向北。', 4)
    }
    this.later()
    this.resolve()
  }
  later() {
    const f = this.f,
      d = this.d
    if (this.s === 4) {
      this.maxD = 245
      if (!f.apprentice) {
        this.task('闯入铸剑坊', '用横斩清开拦路的赤绳守卫', P(0, 220))
        if (d >= 213 && !this.battle)
          this.fight(
            '炉前 · 重甲试剑',
            [
              ['lion', -4, 224],
              ['lion', 5, 225],
              ['lantern', 0, 232],
            ],
            () => {
              f.apprentice = true
              this.mark(4, 0, 218)
              this.show('钟索的另一头', '靠近铸炉，唤醒执炉将。', 4)
            }
          )
      } else {
        this.task('试剑执炉将', '格开横扫或绕背破甲，避开红圈中的砸地', sites.forge)
        this.option(
          '唤醒执炉将',
          sites.forge,
          () => {
            this.pos.copy(P(0, 218))
            this.yaw = this.camYaw = 0
            this.fight('铸剑坊 · 执炉将', [['smith', 0, 236]], () => {
              f.smith = true
              this.power = 3
              this.mark(5, 0, 239)
              this.play('mount', () => {
                this.camYaw = this.yaw = 0
                this.story('获得剑镡 · 万壑归鸣', '剑势已满。靠近敌人按 R 释放。西侧后院，还有一位故人等你。', 6)
                this.sound('reward', this.pos.clone())
              })
            })
            const brief = () => this.show('格开横扫，闪出红圈', '贴近炉边，诱使重锤击中风箱。', 5)
            if (!f.forgeIntro) {
              f.forgeIntro = true
              this.persist()
              this.play('forge', brief)
            } else brief()
          },
          4
        )
      }
    } else if (this.s === 5) {
      this.maxD = f.mast ? 310 : 290.7
      if (!f.rush) {
        this.task('跟上钟声', '西院可选过招。走上城墙，按 R 斩开妖群。', P(0, 252))
        if (d > 246 && !this.battle)
          this.fight(
            '城头 · 剑啸',
            [
              ['kite', -2.4, 251],
              ['lion', 1, 253],
              ['lantern', 3, 251],
            ],
            () => {
              f.rush = true
              this.mark(5, 0, 254)
              this.show('城门在崩塌', '躲开落梁的红色范围，追上负钟兽。', 4)
            }
          )
      } else if (!f.mast) {
        this.task('第三门 · 斩索', '靠近东侧朱绳，切开吊索', sites.mast)
        planGates(this)
        this.option('斩开吊索', sites.mast, () => {
          this.start('heavy')
          this.sound('snap', sites.mast)
          f.mast = true
          this.mark(5, 0, 288, false)
          this.play('shelter', () => {
            this.camYaw = this.yaw = 0
            this.beams[2] = 3
            this.story('它在护着车里的人。', '快追上去。被困的，是它。', 4)
          })
        })
      } else {
        this.task('解开它', '通过最后一道门，抵达剑碑', P(0, 308))
        if (d > 306) {
          this.mark(6, 0, 309)
          this.show('剑碑 · 休整', '左侧木梯可返回银杏街。右侧剑碑通向鸣钟台。', 4)
        }
      }
    } else if (this.s === 6) {
      if (!f.tablet) {
        this.maxD = 323
        this.task('准备登台', '左侧木梯可回访古街。准备好后触碰剑碑。', sites.tablet)
        this.option(
          '剑碑 · 前往最终战',
          sites.tablet,
          () => {
            f.tablet = true
            this.power = 3
            this.mark(6, 0, 319)
            this.show('气血与剑势已补足', '步入鸣钟台。', 3)
          },
          3
        )
      } else {
        this.minD = 306
        this.maxD = 361
        this.task('步入鸣钟台', '斩断镇妖索，释放守兽', P(0, 333))
        if (d > 325 && !this.battle) this.beginBoss()
      }
    } else if (this.s === 7) {
      this.minD = 325
      if (!f.push) {
        const where = P(0, this.cartD - pushOffset)
        this.task('护送运钟车', '靠近车后按 E 开始推车', where)
        if (!this.pendingTravel)
          this.option(
            '推车上楼',
            where,
            () => {
              this.pendingTravel = true
              this.pos.copy(where)
              this.yaw = this.camYaw = 0
              this.eventLock = 0.12
              this.cartSpeed = 0
              this.story('守兽扶住了车辕。', '你们一起把古钟送回钟楼。', 4)
            },
            3.6
          )
        else {
          this.task('推车上楼', '前进加力，后退键刹车，松开自动随行', P(0, 386))
          this.eventLock = 0.1
        }
      } else if (!f.hoist) {
        this.task('归钟入楼', '摇动西侧绞盘，重新挂起巨钟', sites.winch)
        this.option('拉动绞盘', sites.winch, () => {
          f.hoist = true
          this.mark(7, -4, 389)
          this.play('lift', () => {
            this.bellY = 1
            this.camYaw = this.yaw = face(this.pos, sites.rope)
            this.show('归钟入楼', '回到朱绳边，敲响归城钟。', 3.8)
          })
        })
      } else {
        this.task('敲响第三声', '拉动朱绳，告诉渡口的人可以回家了', sites.rope)
        if (this.bellY >= 1)
          this.option(
            '敲响归城钟',
            sites.rope,
            () => {
              this.camYaw = this.yaw = 0
              this.play('home', () => {
                this.pos.copy(P(10, 137))
                this.yaw = this.camYaw = Math.PI
                this.mark(8, 10, 137)
                this.story('对岸传来一声船笛。', '风把店铺的窗纸吹开了。沿长街回到渡口。', 5)
              })
            },
            3.4
          )
      }
    } else if (this.s === 8) {
      this.maxD = 148
      this.guided = true
      this.task('沿旧路归家', '回到断云桥，看渡船靠岸', d > 78 ? P(10, 74) : d > 26 ? P(0, 23) : sites.finish)
      if (d < 115 && f.shade && !f.hint_tea) {
        f.hint_tea = true
        this.play('tea')
      }
      if (d < 115 && !f.shade) this.hintOnce('tea', '茶铺的灶火重新燃了起来。', '', 4)
      if (d < 88)
        this.hintOnce(
          'boat',
          f.boat ? '两只纸船，并着肩过了桥洞。' : '那只纸船还浮在水上。',
          f.bell ? '檐下风铃，和发间的铜铃一同和鸣。' : '',
          4
        )
      if (d < 61 && !f.hint_friend) {
        f.hint_friend = true
        this.play('return')
      }
      if (d < 23)
        this.option(
          '收剑 · 回家',
          sites.finish,
          () => {
            this.play('end', () => this.finish())
          },
          4
        )
    }
  }
  resolve() {
    if (this.battle && !this.special) {
      if (this.battle.includes('旧友')) {
        this.minD = 221
        this.maxD = 241
      } else if (this.boss?.kind === 'boss') {
        this.minD = 325
        this.maxD = 361
      } else if (this.boss?.kind === 'smith') {
        this.minD = 215
        this.maxD = 245
        this.limit = 15
      } else if (this.battleDepth >= 78 && this.battleDepth <= 148) {
        this.minD = 79
        this.maxD = 147
      } else if (this.s === 1) {
        this.minD = 25
        this.maxD = 58
      } else if (this.s === 3) {
        this.minD = 184
        this.maxD = 201
      } else if (this.s === 4) {
        this.minD = 212
        this.maxD = 245
      } else if (this.s === 5) {
        this.minD = 245
        this.maxD = 257
      } else if (this.boss?.kind === 'shade') {
        this.minD = 306
        this.maxD = 323
      }
      const a = this.target || this.enemies.find((e) => e.alive)
      this.options = []
      if (this.d > 80 && this.d < 145 && this.pos.x > 0 && !this.f.cloth)
        this.option(
          '落下戏幕 · 截断流火',
          sites.cloth,
          () => {
            this.f.cloth = true
            this.shots = []
            this.sound('snap', sites.cloth)
            this.enemies.forEach((e) => {
              if (e.kind === 'lantern') {
                e.set('hit', 3)
                e.cd = 1.2
              }
            })
          },
          4
        )
      if (a)
        this.task(
          this.battle,
          a.kind === 'boss'
            ? a.state === 'stagger'
              ? '赤绳外露，立即出剑'
              : a.phase === 2
                ? '双波连闪，压顶后猛攻'
                : '击破前甲，再斩赤绳'
            : a.kind === 'smith'
              ? '绕背削甲，F 听刃，红圈闪开'
              : '左键连击  ·  右键破甲  ·  空格闪避',
          a.pos
        )
    }
    if (this.s === 0 && this.fighting)
      this.task('救下被困的纸鸢', '左键击散灯妖，用 F 把流火弹回去', this.enemies.find((e) => e.alive)!.pos)
    if (this.special && this.boss) {
      this.minD = 325
      this.task('最后一剑', '走近前爪按左键，割断绳芯', this.boss.pos)
    }
    if (this.eventLock > 0 || this.pendingTravel) this.options = []
    this.interact = this.options
      .filter((x) => dist(x.at, this.pos) <= x.r)
      .sort((a, b) => dist(a.at, this.pos) - dist(b.at, this.pos))[0]
  }
  tick(dt: number) {
    if (this.complete) return
    this.saved.sec += dt
    this.kiteAge += dt
    this.echoAge += dt
    this.streamAge += dt
    this.grateAge += dt
    if (this.s === 3 && !this.f.bridge && !this.battle) this.waterTime += dt
    if (this.scene) {
      const s = this.scene
      this.time += dt
      s.advance(dt, (k) => {
        const at = s.id === 'shelter' ? P(-2, 298, 2.8) : s.id === 'home' ? P(0, 391, 5) : this.pos.clone()
        if (s.id === 'release' && k === 'snap' && this.boss) {
          this.emit({ what: 'sever', at: this.wrist(this.boss), source: this.boss, dir: fwd(this.yaw) })
        } else this.sound(k, at)
      })
      if (s.id === 'lift') this.bellY = clamp(s.age / 2.68)
      if (s.u >= 1) this.endScene()
      return
    }
    if (this.dead) {
      this.step(dt)
      return
    }
    if (this.wait > 0) {
      this.wait -= dt
      if (this.wait <= 0) this.next()
    }
    if (this.s === 8) this.endT += dt
    if (this.f.bridge) this.rise = Math.min(1, this.rise + dt * 0.58)
    if (this.f.hoist) this.bellY = Math.min(1, this.bellY + dt * 0.38)
    if (this.pendingTravel) {
      const brake = this.pushControl < 0
      const incline = 1 - 1.28 * (archHeight(this.cartD + 0.5) - archHeight(this.cartD - 0.5))
      const drive = brake ? 0 : this.pushControl > 0 ? 3.6 : 3.08 * incline
      const target = Math.min(drive, Math.sqrt(2 * 4.6 * (386 - this.cartD)))
      this.cartSpeed += clamp(target - this.cartSpeed, -dt * 6.85, dt * 4.85)
      const prev = this.cartD
      this.cartD = Math.min(386, this.cartD + dt * this.cartSpeed)
      if (Math.floor(prev / 2) !== Math.floor(this.cartD / 2)) this.sound('rollCart', P(0, this.cartD))
      this.pos.copy(P(0, this.cartD - pushOffset, archHeight(this.cartD - pushOffset)))
      this.yaw = 0
      if (this.cartD >= 385.995) {
        this.pendingTravel = false
        this.f.push = true
        this.cartSpeed = 0
        this.cartD = 386
        this.mark(7, 0, 384)
      }
    }
    if (this.battle) {
      this.battleAge += dt
      if (!this.fighting && !this.special) {
        this.battle = ''
        this.boss = this.focus = undefined
        this.shots = []
        this.done()
      }
    }
    this.plan()
    if (this.scene) return
    if (this.lesson) {
      this.step(dt)
      if (dist(this.pos, this.lesson.item.at) > 9.12) this.endDrill()
      return
    }
    if (this.s === 5 && this.f.rush && !this.f.mast && stepGates(this, dt)) return
    const smith = this.boss
    if (
      smith?.kind === 'smith' &&
      smith.state === 'crush' &&
      smith.hit &&
      smith.armor > 0 &&
      columns.slice(3, 5).some((p) => dist(p, smith.pos) < 4)
    ) {
      this.deal(smith, 18, 999, 'heavy')
      this.show('风箱反冲', '背甲已经裂开。', 1.8)
    }
    if (this.s === 8 || this.pendingTravel) this.pressed = false
    this.step(dt)
    collideScenery(this, dt)
    if (this.battle.includes('旧友') && this.pos.x > -16.9) this.pos.x = -16.9
    if (this.f.cloth && this.d > 80 && this.d < 145)
      this.shots = this.shots.filter((q) => q.pos.x < 3 || Math.abs(q.pos.z + 107) > 0.35)
  }
}
