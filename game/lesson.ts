import { P, dist, face, turn, Enemy } from './core'
import type { Combat } from './combat'

// 木人不计入战绩。出招、弹道、击中时刻与其他对手走同一套判定。
export const drills = [
  { key: 'air', at: P(-10.4, 195), label: '挑月桩', subject: '挑空追击', gap: 2.2 },
  { key: 'fire', at: P(10.4, 195), label: '听刃桩', subject: '反弹流火', gap: 6.4 },
  { key: 'iron', at: P(10.9, 221), label: '披甲桩', subject: '削甲与回锋', gap: 2.6 },
] as const
export type Drill = (typeof drills)[number]
const sequence = ['light1', 'light2', 'launch', 'air', 'slam']
const strokes: Record<string, string> = {
  light1: '一式',
  light2: '二式',
  light3: '穿云',
  sweep: '回澜',
  launch: '挑月',
  air: '追云',
  slam: '落斩',
  heavy: '重斩',
  counter: '回锋',
  riposte: '反斩',
  parry: '听刃',
  ult: '万壑归鸣',
  reflect: '流火回击',
}

export class Lesson {
  private restore: () => void
  chain = 0
  parries = 0
  broken = 0
  hits = 0
  damage = 0
  last = ''
  passed = false
  enemy: Enemy
  constructor(
    public item: Drill,
    g: Combat
  ) {
    const { at, gap, key } = item
    const { health, meds, power, pos, camYaw, yaw } = g
    const { ultimates, counters, best, parries } = g.saved
    const begin = pos.clone()
    this.restore = () => {
      Object.assign(g, { health, meds, power, camYaw, yaw })
      Object.assign(g.saved, { ultimates, counters, best, parries })
      g.pos.copy(begin)
      // 还原到桩前，避免激活时与桩中心重叠。
      if (dist(g.pos, at) < 1) g.pos.copy(at).add(P(0, -1.35))
    }
    g.clear()
    g.pos.copy(at).add(P(0, -gap))
    g.camYaw = g.yaw = 0
    const e = (this.enemy = g.spawn('post', at.x, -at.z))
    e.cd = 1.3
    if (key === 'iron') e.armor = e.amax = 96
    if (g.saved.flags.smith) g.power = 3
    g.focus = e
  }
  end(g: Combat) {
    g.clear()
    this.restore()
    if (this.passed) g.saved.flags['learned_' + this.item.key] = true
  }
  advance(g: Combat, e: Enemy, dt: number) {
    const k = this.item.key
    e.knock.set(0, 0, 0)
    if (e.state === 'stagger' && e.timed >= 1) e.armor = e.amax
    if (e.state !== 'idle') return false
    e.yaw = turn(e.yaw, face(e.pos, g.pos), dt * 7)
    e.cd -= dt
    if (k === 'air' || e.cd > 0 || g.action === 'ult' || (k === 'iron' && dist(g.pos, e.pos) > 3)) return true
    const action = k === 'fire' ? 'fire' : 'sweep'
    e.set(action, (action === 'fire' ? 1.62 : 1.74) * (g.saved.mode === 'story' ? 1.15 : 1))
    g.emit({ what: 'tell', at: e.pos.clone(), source: e, style: action })
    return true
  }
  get info() {
    const k = this.item.key
    if (k === 'air')
      return this.passed
        ? '追云落已成  ·  可继续试剑'
        : ['左键起手，再按一次左键', '接左键，再按右键挑月', '按右键挑月', '左键空中追击', '右键落斩'][this.chain]
    if (k === 'fire')
      return this.passed ? '连续听刃  ·  可继续试剑' : '火球临身按 F 反弹　' + this.parries + ' / 2'
    return this.passed ? '试试精准闪避后按左键回锋' : '按住右键蓄斩，或 F 格开横扫后按右键'
  }
  hit(g: Combat, e: Enemy, a: string, h: number, armor: number, crack: boolean) {
    const name = a === 'heavy' && g.charged ? '开山' : strokes[a] || '剑气'
    this.hits++
    this.damage += h
    this.last = name + '　' + (armor ? '削甲 ' + armor + '　' : '') + '伤害 ' + h
    if (this.item.key === 'air') {
      if (a === 'light1') this.chain = 1
      else if (sequence[this.chain] === a) this.chain++
      else this.chain = 0
    }
    if (a === 'reflect') this.parries++
    if (crack) {
      this.broken++
      e.duration = 2.7
    }
    const win = this.chain === sequence.length || this.parries >= 2 || this.broken > 0
    if (win && !this.passed) {
      this.passed = true
      g.show('习得 · ' + this.item.subject, '可继续练习。按 E 收剑离场。', 2.2)
      g.sound('reward', e.pos.clone())
    }
    if (this.chain === sequence.length) this.chain = 0
  }
}
