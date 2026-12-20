import { Vector3 as V } from 'three'
export { V }
export const P = (x = 0, d = 0, y = 0) => new V(x, y, -d)
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const dist = (a: V, b: V) => Math.hypot(a.x - b.x, a.z - b.z)
export const face = (a: V, b: V) => Math.atan2(a.x - b.x, a.z - b.z)
export const fwd = (angle: number) => new V(-Math.sin(angle), 0, -Math.cos(angle))
export const delta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const turn = (a: number, b: number, r: number) => a + delta(a, b) * clamp(r)
export const PI = Math.PI
export type Kind = 'lion' | 'kite' | 'lantern' | 'boss' | 'smith' | 'shade' | 'post'
export const labels = {
  lion: '镇门石狮',
  kite: '断线纸鸢',
  lantern: '噬火灯妖',
  boss: '负钟兽',
  smith: '执炉将',
  shade: '旧日剑影',
  post: '试剑木人',
}
export const hp = { lion: 126, kite: 88, lantern: 78, boss: 448, smith: 516, shade: 297, post: 500 }
export const radius = { lion: 0.83, kite: 0.55, lantern: 0.5, boss: 1.92, smith: 0.91, shade: 0.43, post: 0.54 }
export const acts: Record<string, number> = {
  light1: 0.42,
  light2: 0.43,
  light3: 0.6,
  sweep: 0.64,
  launch: 0.58,
  air: 0.43,
  slam: 0.58,
  heavy: 0.76,
  dodge: 0.43,
  counter: 0.58,
  parry: 0.4,
  riposte: 0.62,
  ult: 1.42,
  hit: 0.32,
  heal: 0.72,
  interact: 0.64,
  win: 1.45,
}
export const attack: Record<string, number[]> = {
  // 生命削减、削甲、剑路半径、半角、前冲
  light1: [17, 9, 2.05, 1.3, 0.58],
  light2: [21, 12, 2.1, 1.44, 0.55],
  light3: [35, 20, 2.42, 0.85, 1.15],
  sweep: [25, 17, 2.62, 2.65, 0.45],
  launch: [24, 26, 2.08, 1.04, 0.68],
  air: [27, 18, 2.45, 1.17, 0.65],
  slam: [49, 34, 3, 2.6, 0.9],
  heavy: [34, 34, 2.22, 1.04, 1],
  counter: [52, 62, 2.85, 1.5, 1.36],
  riposte: [47, 54, 2.48, 1.38, 1],
  ult: [38, 36, 5.8, Math.PI, 1.2],
}
export class Enemy {
  glow = 1
  impactSide = 1
  imitate = 'light3'
  evade = 0
  grace = 0
  exposed = false
  pos: V
  home: V
  yaw = PI
  height = 0
  vY = 0
  speed = 0
  kind: Kind
  life: number
  max: number
  armor = 0
  amax = 0
  phase = 1
  broken = 0
  side = 1
  flash = 0
  timer = 0
  duration = 1
  state = 'idle'
  last = ''
  hit = false
  cd = 0.7
  wind = 0
  count = 0
  alive = true
  move = new V()
  stun = 0
  knock = new V()
  stop = 0
  die = 0
  ranged = 0
  hard = false
  idx: number
  goal = 0
  constructor(kind: Kind, x: number, d: number, i: number, mul = 1) {
    this.kind = kind
    this.pos = P(x, d, floor(x, d))
    this.home = this.pos.clone()
    this.max = this.life = Math.round(hp[kind] * mul)
    this.idx = i
    this.armor = this.amax = kind === 'boss' ? 242 : kind === 'smith' ? 122 : kind === 'lion' ? 38 : 0
  }
  get radius() {
    return radius[this.kind]
  }
  get timed() {
    return this.duration ? clamp(this.timer / this.duration) : 0
  }
  set(state: string, duration = 1) {
    this.timer = 0
    this.state = state
    this.duration = duration
    this.hit = false
    this.speed = 0
  }
}
// 敌招范围只在这里定义一次，由战斗判定和地面预警共同使用。
export function footprint(e: Enemy) {
  const crush = e.state === 'crush',
    sweep = e.state === 'sweep'
  return {
    range: e.radius + (crush ? 4.8 : sweep ? 2.32 : e.kind === 'boss' ? 2.1 : 1.65),
    angle: crush ? PI : sweep ? 2.6 : 1.5,
  }
}
export function archHeight(d: number) {
  return d <= 362 || d >= 382 ? 0 : 0.64 * Math.sin(((d - 362) * PI) / 20) ** 2
}
export const pushOffset = 2.62
export function floor(x: number, d: number) {
  return d >= 362
    ? archHeight(d)
    : x < 0 && d > 78 && d < 148
      ? Math.min(6, (d - 78) * 0.375, (148 - d) * 0.375)
      : 0
}
// 关卡以向北的里程划分。斜坡与平路之间不允许穿墙抄近道。
export function bounds(d: number, x: number): number[] {
  if (d < 24) return [-4.13, 4.13]
  if (d < 58) return [-12.52, 12.52]
  if (d < 78) return [-17.5, 17.5]
  if (d < 148) return x < -1 ? [-17.48, -6.52] : [3.52, 18.48]
  if (d < 170) return [-17.4, 17.4]
  if (d < 184) return [-3.62, 3.62]
  if (d < 202) return [-14.4, 14.4]
  if (d < 214) return [-4.5, 4.5]
  if (d < 246) return [d > 220.6 && d < 241.4 ? -32.4 : -15.45, 15.45]
  if (d < 306) return [-5.55, 5.55]
  if (d < 324) return [-11.55, 11.55]
  if (d < 362) return [-18.45, 18.45]
  if (d < 382) return [-6.45, 6.45]
  return [-11.45, 11.45]
}
export const columns = [
  P(7, 96),
  P(15, 110),
  P(7, 123),
  P(-6, 231),
  P(6, 231),
  P(-12, 336),
  P(12, 336),
  P(-12, 350),
  P(12, 350),
]
export const circleRadius = (i: number) => (i < 3 ? 0.57 : i < 5 ? 0.73 : 0.88)
export type Input = 'left' | 'right' | 'release' | 'dodge' | 'parry' | 'ult' | 'heal' | 'use' | 'lock' | 'cycle'
export type Effect = {
  what: string
  at?: V
  source?: Enemy
  dir?: V
  amount?: number
  text?: string
  sub?: string
  life?: number
  style?: string
  time?: number
}
export type Shot = { pos: V; vel: V; owner: Enemy; age: number; back: boolean }
export type Ring = {
  center: V
  r: number
  max: number
  speed: number
  passed: boolean
  delay: number
  source?: Enemy
  training: boolean
  chime?: boolean
}
export type Difficulty = 'story' | 'normal' | 'master'
export const difficulties = { story: '游历', normal: '侠行', master: '问剑' }
export const chapterNames = [
  '断云桥',
  '镇狮山门',
  '银杏岔路',
  '沉钟水院',
  '铸剑坊',
  '望钟城墙',
  '鸣钟台',
  '归钟楼',
  '人间烟火',
]
export function fresh(mode: Difficulty = 'normal') {
  return {
    version: 2,
    mode,
    stage: 0,
    flags: {} as Record<string, boolean>,
    x: 0,
    d: 0,
    power: 0,
    west: false,
    sec: 0,
    falls: 0,
    parries: 0,
    counters: 0,
    ultimates: 0,
    kills: 0,
    best: 0,
    played: 0,
  }
}
export type Save = ReturnType<typeof fresh>
export const adventureTime = (sec: number) =>
  [Math.floor(sec / 60), Math.floor(sec % 60)].map((n) => String(n).padStart(2, '0')).join(':')
export function worldMove(
  pos: V,
  dx: number,
  dz: number,
  lo: number,
  hi: number,
  limitX = Infinity,
  collide = true
) {
  const a = clamp(-pos.z, lo, hi)
  const [left, right] = bounds(a, pos.x)
  pos.x = clamp(pos.x + dx, Math.max(left, -limitX), Math.min(right, limitX))
  let d = clamp(a - dz, lo, hi)
  const [nx, xx] = bounds(d, pos.x)
  if (pos.x < nx || pos.x > xx) d = a
  pos.z = -d
  if (collide)
    columns.forEach((c, i) => {
      const len = dist(pos, c),
        r = circleRadius(i) + 0.36
      if (len < r && len > 0) {
        pos.x += ((pos.x - c.x) * (r - len)) / len
        pos.z += ((pos.z - c.z) * (r - len)) / len
      }
    })
  pos.y = floor(pos.x, -pos.z)
}
