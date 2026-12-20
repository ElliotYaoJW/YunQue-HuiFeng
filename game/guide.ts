import { P, V, clamp, floor, bounds, circleRadius, columns, dist } from './core'
import type { Journey } from './journey'

export const tales = [
  ['boat', '纸船靠岸', '沿银杏街水渠拨开两处水栅，放纸船回渡口。', '药囊上限增加一份'],
  ['bell', '余音未歇', '在听风廊敲小钟，光环靠近脚边时连续闪避两次。', '获得发铃，回锋时出现和声'],
  ['shade', '旧友过招', '击败执炉将，去铸剑坊西院，与师父的剑影过招。', '获得银杏剑穗，开放剑碑复练'],
] as const
export type Tale = (typeof tales)[number][0]
export function allowed(g: Journey, n: Tale) {
  return g.s >= 2 && g.s <= 6 && !g.f.tablet && !g.f[n] && (n !== 'shade' || !!g.f.smith)
}
export function goal(g: Journey) {
  if (g.tracking && allowed(g, g.tracking) && !g.battle) {
    if (g.s === 6 && g.d > 301 && g.tracking !== 'shade')
      return { p: P(-4, 309), name: '借木梯前往古街', info: '返回银杏树下，前往支线地点' }
    if (g.tracking === 'boat')
      return {
        p: g.f.grate1 ? P(6, 135) : P(14, 91),
        name: '纸船靠岸',
        info: g.f.grate1 ? '沿水道清开北面水栅' : '去银杏街南侧的水栅旁',
      }
    if (g.tracking === 'bell') return { p: P(-14, 114, 6), name: '余音未歇', info: '登上听风廊，敲响小铜钟' }
    return { p: P(-24, 232), name: '旧友过招', info: '到铸剑坊西院寻觅旧友' }
  }
  if (g.s === 6 && g.d < 167 && g.f.ladder && !g.battle)
    return { p: P(-4, 69), name: '重登城墙', info: '回到银杏树下，登梯直达剑碑' }
  return { p: g.goal, name: g.objective, info: g.extra }
}
// 路标取可见的最近拐点。各拐点在可行走区域中互相连接，避免直线引导穿墙或下水。
const seeds = [
  [0, 6],
  [0, 24],
  [0, 39],
  [0, 56],
  [0, 68],
  [0, 74],
  [-11, 69],
  [-11, 76],
  [-11, 82],
  [-11, 103],
  [-11, 124],
  [-11, 146],
  [-11, 151],
  [11, 69],
  [11, 76],
  [11, 82],
  [11, 94],
  [11, 115],
  [11, 132],
  [11, 146],
  [11, 151],
  [-12, 157],
  [0, 154],
  [12, 157],
  [0, 166],
  [0, 172],
  [0, 181],
  [0, 189],
  [0, 198],
  [0, 207],
  [0, 216],
  [-18, 225],
  [-14, 228],
  [-11, 234],
  [-23, 228],
  [0, 230],
  [0, 240],
  [0, 249],
  [0, 267],
  [0, 283],
  [0, 303],
  [0, 310],
  [0, 322],
  [0, 336],
  [0, 351],
  [0, 358],
  [0, 370],
  [0, 385],
  [0, 395],
]
for (const [i, p] of columns.entries()) {
  for (const x of [-1, 1])
    for (const d of [-1, 1]) {
      const r = circleRadius(i) + 0.92
      seeds.push([p.x + x * r, -p.z + d * r])
    }
}
const nodes = seeds.map(([x, d]) => P(x, d, floor(x, d)))
function pass(a: V, b: V) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    dd = dx * dx + dz * dz
  const steps = Math.ceil(Math.sqrt(dd) * 1.8)
  for (let n = 1; n < steps; n++) {
    const d = -a.z - (dz * n) / steps,
      x = a.x + (dx * n) / steps
    const [lo, hi] = bounds(d, x)
    if (x < lo + 0.06 || x > hi - 0.06) return false
  }
  for (const [i, p] of columns.entries()) {
    const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dd || 1))
    if (Math.hypot(a.x + t * dx - p.x, a.z + t * dz - p.z) < circleRadius(i) + 0.354) return false
  }
  return true
}
const links = nodes.map((a) =>
  nodes.flatMap((b, i) => {
    const d = dist(a, b)
    return d > 0 && d < 42 && pass(a, b) ? [{ i, d }] : []
  })
)
export function way(a: V, b: V) {
  if (pass(a, b)) return b
  const score = nodes.map(() => Infinity),
    back = nodes.map(() => -1)
  const open = new Set<number>()
  for (const [i, n] of nodes.entries()) {
    const d = dist(a, n)
    if (d < 44 && pass(a, n)) {
      score[i] = d
      open.add(i)
    }
  }
  let best = Infinity,
    node = -1
  while (open.size) {
    let at = -1,
      low = Infinity
    for (const i of open)
      if (score[i] < low) {
        low = score[i]
        at = i
      }
    if (low > best || at < 0) break
    open.delete(at)
    const p = nodes[at],
      remain = dist(p, b)
    if (low + remain < best && remain < 49 && pass(p, b)) {
      best = low + remain
      node = at
    }
    for (const edge of links[at])
      if (low + edge.d < score[edge.i]) {
        score[edge.i] = low + edge.d
        back[edge.i] = at
        open.add(edge.i)
      }
  }
  while (node !== -1) {
    if (pass(a, nodes[node])) return nodes[node]
    node = back[node]
  }
  return b
}
export class Compass {
  last = P(99, 99)
  current = P()
  target = P()
  next(g: Journey) {
    const b = goal(g).p
    if (dist(this.last, g.pos) > 0.45 || dist(b, this.target) > 0.1 || dist(g.pos, this.current) < 0.55) {
      this.last.copy(g.pos)
      this.target.copy(b)
      this.current.copy(way(g.pos, b))
    }
    return this.current
  }
}
// 路线图沿主街展开。水院分流与木梯连线保留真实的连通关系。
export function chart(g: Journey) {
  const marks = [
    [0, 0, '断云桥'],
    [0, 41, '镇狮山门'],
    [-10, 111, '听风廊'],
    [11, 111, '银杏街'],
    [0, 168, '沉钟水院'],
    [-24, 232, '旧友庭'],
    [0, 232, '铸剑坊'],
    [0, 273, '望钟城墙'],
    [0, 313, '剑碑'],
    [0, 345, '鸣钟台'],
    [0, 392, '归钟楼'],
  ] as const
  const x = (a: number) => 162 + 3.67 * a,
    y = (d: number) => 456 - d * 1.07
  const target = goal(g).p
  const xx = g.d > 78 && g.d < 148 ? (g.pos.x > 0 ? 11 : -10) : g.pos.x < -16 ? -24 : 0
  const tx = -target.z > 78 && -target.z < 148 ? (target.x > 0 ? 11 : -10) : target.x < -16 ? -24 : 0
  const base =
    '<svg viewBox="0 0 340 497" class="map" role="img" aria-label="云阙古城行迹">' +
    '<defs><linearGradient id="river"><stop stop-color="#76b5b0" stop-opacity="0"/><stop offset=".5" stop-color="#76b5b0" stop-opacity=".4"/><stop offset="1" stop-color="#76b5b0" stop-opacity="0"/></linearGradient></defs>' +
    '<path fill="none" d="M10 264 Q110 267 168 262 T331 272" stroke="url(#river)" stroke-width="24"/>' +
    '<g fill="none" stroke="#cea56f" stroke-width="2.1" stroke-linejoin="round">' +
    '<path d="M162 456V388L125 372V299L162 288V35 M162 388L202 372V299L162 288 M162 208H74" />' +
    (g.f.ladder ? '<path stroke="#90cabb" stroke-dasharray="4 6" d="M162 121H26V382H162"/>' : '') +
    '</g>'
  const stops = marks
    .map(([a, d, title]) => {
      const left = a < 0,
        xx = x(a),
        yy = y(d),
        anchor = left ? 'end' : 'start'
      return (
        '<circle cx="' +
        xx +
        '" cy="' +
        yy +
        '" r="4.5" stroke="#edc286" fill="#16313b"/>' +
        '<text x="' +
        (xx + (left ? -11 : 11)) +
        '" y="' +
        (yy + 5) +
        '" font-size="14" text-anchor="' +
        anchor +
        '" fill="#f8e2b8">' +
        title +
        '</text>'
      )
    })
    .join('')
  return (
    base +
    stops +
    '<g transform="translate(' +
    x(tx) +
    ',' +
    y(-target.z) +
    ') rotate(45)"><rect x="-7" y="-7" width="14" height="14" fill="#50371f" stroke="#ffca6d" stroke-width="2"/></g>' +
    '<g transform="translate(' +
    x(xx) +
    ',' +
    y(g.d) +
    ')"><circle r="12" fill="#53c8bb" opacity=".28"/><circle r="6" fill="#91f4dd" stroke="#102334"/></g>' +
    '<text x="10" y="29" font-size="12" fill="#c7a66d">北  ↑</text></svg>'
  )
}
