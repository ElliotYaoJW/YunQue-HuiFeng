import { Orchestra, type Voice } from './score-voices'

export type SceneMusic = 'road' | 'combat' | 'beast' | 'fury' | 'escort' | 'town' | 'gallery'
type Book = { harmony: string; melody: string[] }

// 《空楼闻钟》。d → a → g → f 是钟楼的四音动机。按乐句手写旋律，和声另分声部。
// 小写以中央 C 为起点，大写高八度，b 为降 B，h 为低音 A。数字是拍格，- 留白，~ 倚音。
const bridge: Book = {
  harmony: 'DBFG DCGA FGDC BGAD DBCF GBCA DBFG BCGD'.replaceAll(' ', ''),
  melody: [
    '-2 d2 ~a6 g2 f4',
    'g3 a1 C4 a5 -3',
    '-2 a2 ~D6 C2 a2 g2',
    'f3 g1 d7 -5',
    'd3 f1 a4 g3 f1 d4',
    '-2 g2 a2 C2 ~D6 C2',
    'a3 g1 f4 g2 a2 g4',
    'd10 -4 h2',
    'c3 d1 f4 g4 a4',
    'C6 a2 g3 f1 d4',
    '-2 f2 a2 g2 ~f5 d1 c2',
    'd4 g6 -6',
    'f2 g2 a4 ~D4 C2 a2',
    'g5 a1 g2 f4 d4',
    'e2 g2 a3 C1 a4 g2 e2',
    'd9 -7',
    'd2 a2 ~D6 C2 a4',
    'C3 a1 g2 a2 f6 -2',
    'g4 ~C4 D3 C1 a4',
    'f2 a2 g2 f2 d6 -2',
    'g3 a1 C2 D2 F4 D4',
    '~D4 C2 a2 C3 a1 g2 f2',
    'g4 a2 C2 ~D4 a4',
    'g3 e1 d7 -5',
    '-2 d2 a5 g1 f2 d4',
    'f4 g2 a2 ~C5 -3',
    'a2 g2 f2 d2 c3 d1 f4',
    'g7 f1 d4 -4',
    'f2 a2 C3 a1 g4 f4',
    'g3 f1 d2 c2 d6 -2',
    '-2 h2 d4 g2 f2 e4',
    'd10 -6',
  ],
}
const skirmish: Book = {
  harmony: 'DDBC DFFG BGDA DBCA DGCF BFGD GBCA DBGD'.replaceAll(' ', ''),
  melody: [
    'd3 a3 g2 f3 d1 -4',
    'd2 f2 a2 g2 f2 g2 a4',
    '~C5 a1 g2 a4 g2 f2',
    'g4 -2 d2 c4 -4',
    'd2 f1 g1 a4 D4 C4',
    'a3 C1 a2 g2 f6 -2',
    'f3 g1 a2 C2 D3 C1 a4',
    'g6 f2 d4 -4',
    'f3 g1 a4 C3 a1 g2 f2',
    'g4 -2 a2 C4 a2 g2',
    '~a5 g1 f2 d3 a1 g2 f2',
    'e4 g4 a4 -4',
    'D3 a1 g2 f2 a4 g2 f2',
    'g2 a2 C4 a3 g1 f4',
    'g3 a1 C2 D2 C2 a2 g4',
    'd8 -4 h2 c2',
    'd4 ~a4 g3 f1 d4',
    'g6 a2 C3 a1 g4',
    'g2 C2 D4 G3 F1 D2 C2',
    'a6 g2 f6 -2',
    'f2 a2 C3 D1 F4 D4',
    'D3 C1 a2 g2 a4 f4',
    'g2 f2 d2 f2 g3 a1 C4',
    'D8 -8',
    'g2 a2 D3 C1 a4 g4',
    'f2 d2 f2 a2 C2 a2 g4',
    'g2 C2 a3 C1 D4 C4',
    'a6 g2 e4 -4',
    'd2 a2 g2 f2 d2 a2 g2 f2',
    'g3 a1 C2 a2 f4 d4',
    'g2 a2 C2 D2 C3 a1 g4',
    'd10 -6',
  ],
}
// 守兽用四组三连拍。裂甲前先听见低弦的五度呼应；断索时同一节拍上加轮指、鼓边与高声部。
const tower: Book = {
  harmony: 'DDGB DBCD DGBC FBAD BCFG DBGA DGBC BGAD'.replaceAll(' ', ''),
  melody: [
    'd3 ~a5 g1 f3',
    'd6 -3 h3',
    'd2 f1 g3 a3 C3',
    'a7 g2 f3',
    'd3 a3 ~D4 C2',
    'a2 C1 a3 f3 d3',
    'g4 a2 C3 g3',
    'd6 -6',
    'd3 a2 g1 f3 d3',
    'g3 a2 C1 D4 C2',
    'a2 g1 f3 ~C3 a3',
    'g6 -3 d3',
    'f2 g1 a3 D3 C3',
    'a4 g2 f3 d3',
    'e3 a3 C2 a1 g3',
    'd7 -5',
    'f2 a1 C3 D3 F3',
    'D4 C2 a3 g3',
    'a2 C1 D3 C3 a3',
    'g6 -3 f3',
    'd2 g1 a3 ~D3 C3',
    'F4 D2 C3 a3',
    'g2 a1 C3 D3 a3',
    'g3 e3 d3 -3',
    'd3 ~a4 g2 f3',
    'g3 a2 C1 D3 C3',
    'a3 f3 g2 f1 d3',
    'c4 d2 g3 -3',
    'a2 g1 f3 C3 a3',
    'g2 a1 g3 f3 d3',
    'e3 g3 a2 g1 f1 e2',
    'd8 -4',
  ],
}
// 绳芯已断，守兽与剑客一起推钟上楼。先由低弦答琴，此处不响钟，留给过场里的第三声。
const uphill: Book = {
  harmony: 'DBGF CGAD FDBG DCFA'.replaceAll(' ', ''),
  melody: [
    '-4 d3 a5 g2 f2',
    'd8 -4 f2 g2',
    'a4 ~g6 f2 d4',
    'c5 d3 f4 -4',
    '-2 c2 g6 a2 g4',
    'd3 f1 g4 ~D6 -2',
    'a4 g3 e1 d4 h4',
    'd9 -7',
    'f4 a4 ~C4 a2 g2',
    'f6 d2 f3 g1 a4',
    '~D6 C2 a2 g2 f4',
    'g8 -8',
    'd4 a3 g1 f3 g1 a4',
    'C4 D4 C3 a1 g4',
    'f4 d2 c2 f4 a4',
    'g3 e1 d6 -6',
  ],
}
const returnSong: Book = {
  harmony: 'FCDB FGCF BGDC FBCA DBFG BCFD FCBF GCDF'.replaceAll(' ', ''),
  melody: [
    'f3 g1 a4 ~C6 a2',
    'g3 a1 g2 f2 d5 -3',
    'd2 f2 ~a6 g2 f4',
    'g4 a2 C2 ~D6 -2',
    'C3 a1 f4 a2 C2 D4',
    'g4 ~D4 C3 a1 g4',
    'f3 g1 a2 g2 f3 d1 c4',
    'f9 -7',
    'a3 C1 D4 F4 D2 C2',
    'a2 g2 ~D5 C1 a2 g4',
    'f3 g1 a4 d2 f2 a4',
    'g6 -2 c2 d2 f4',
    'a3 g1 f2 d2 c4 f4',
    'd2 f2 g2 a2 C3 a1 g4',
    'g4 C2 D2 C3 a1 g4',
    'a8 -8',
    'd2 f2 a3 g1 f2 g2 a4',
    'C3 a1 g2 f2 d6 -2',
    'c2 d2 f2 g2 a2 C2 D4',
    'g7 f1 d4 -4',
    'f2 a2 C2 D2 ~F5 D1 C2',
    'D4 C2 a2 g2 a2 C4',
    'a3 g1 f4 d2 f2 a4',
    'D9 -7',
    '-2 f2 a2 C2 D3 C1 a4',
    'g2 a2 g2 f2 c4 d4',
    'f2 g2 a2 C2 a4 f4',
    'f6 -2 c2 d2 f4',
    'g4 a2 C2 ~D5 C1 a2',
    'g6 f2 d4 c4',
    'd3 f1 a4 g2 f2 d4',
    'f11 -5',
  ],
}
const pitches: Record<string, number> = {
  h: 57,
  c: 60,
  d: 62,
  e: 64,
  f: 65,
  g: 67,
  a: 69,
  b: 70,
  C: 72,
  D: 74,
  E: 76,
  F: 77,
  G: 79,
}
// 低音、低五度、内声部与上方色彩音。群战低弦空五度给击剑声让出中高频。
const chords: Record<string, number[]> = {
  D: [38, 45, 50, 57, 65, 69],
  B: [34, 41, 50, 57, 65, 70],
  F: [41, 48, 53, 57, 60, 67],
  G: [43, 50, 55, 58, 62, 69],
  A: [33, 40, 52, 55, 62, 69],
  C: [36, 43, 52, 55, 62, 67],
}
const drums = [
  'D..m..R.d..mt.r.',
  'D.r...m.d..r..m.',
  'D..m..R.t.m.d..r',
  'D...m.r.D..mtmr.',
  'D..m.tR.d..m',
  'D.r..mD..tr.',
  'D.t..R..d.mr',
  'D..r.mD.tmtr',
  'D.md.mRdt.dm',
  'D.rt.mD..trm',
  'D.t.dmR.dtmr',
  'D.mr.mD.tmtr',
]
type Note = {
  voice: Voice
  midi: number
  at: number
  duration: number
  gain: number
  pan: number
  slide: number
  flick: number
}
const books: Record<SceneMusic, Book> = {
  road: bridge,
  gallery: bridge,
  combat: skirmish,
  beast: tower,
  fury: tower,
  escort: uphill,
  town: returnSong,
}
const tempi: Record<SceneMusic, number> = {
  road: 75,
  gallery: 63,
  combat: 116,
  beast: 96,
  fury: 120,
  escort: 71,
  town: 82,
}

function measure(scene: SceneMusic, bar: number, start: number, turning = false) {
  const boss = scene === 'beast' || scene === 'fury',
    fury = scene === 'fury'
  const danger = boss || scene === 'combat',
    town = scene === 'town',
    escort = scene === 'escort',
    gallery = scene === 'gallery'
  const book = books[scene],
    i = (bar + (fury ? 16 : gallery ? 8 : 0)) % book.melody.length,
    phrase = (i / 8) | 0,
    alternate = !!(bar & 32)
  const short = i % 4 === 3,
    cadence = i % 8 === 7,
    pickup = i % 4 === 0
  const rubato = danger ? 1 : cadence ? 1.083 : short ? 1.035 : pickup ? 0.98 : 1
  const units = boss ? 12 : 16,
    span = turning ? 2.35 : (240 / tempi[scene]) * rubato,
    pulse = span / units
  const chord = chords[book.harmony[i]],
    events: Note[] = []
  // 轻微错开各声部的入拍，同一游戏进度离线与实机保持一致。
  const play = (
    voice: Voice,
    key: number,
    pos: number,
    beats: number,
    volume: number,
    pan: number,
    slide = 0,
    flick = 0
  ) => {
    const lag = 0.007 * Math.sin(bar * 4.5 + events.length * 17.3)
    const at = start + Math.max(0, pos * pulse + lag)
    const softened = scene === 'combat' && voice === 'pipa'
    events.push({
      voice: softened ? 'ruan' : voice,
      midi: key,
      at,
      duration: beats * pulse,
      gain: volume * (softened ? 0.803 : 1) * (0.96 + 0.04 * Math.sin(key * 18.4 + bar)),
      pan,
      slide,
      flick,
    })
  }
  if (turning) {
    // 负钟兽俯身 2.35 秒。让开断绳声，低弦从空五度压向小二度，鼓点收紧后留半拍。
    play('bow', 33, 0.66, 11.1, 0.492, -0.11)
    play('bow', 40, 1.58, 10.1, 0.378, 0.36)
    play('bow', 46, 4.23, 7.2, 0.328, -0.42)
    play('bow', 45, 5.9, 5.75, 0.315, 0.29)
    const roll = [
      [1.8, 32, 0.81],
      [4.81, 34, 0.674],
      [6.32, 37, 0.558],
      [7.52, 40, 0.476],
      [8.42, 43, 0.542],
      [9.1, 45, 0.538],
      [9.62, 43, 0.614],
      [10.06, 41, 0.578],
      [10.47, 37, 0.629],
      [10.82, 33, 0.787],
    ]
    for (const [at, key, volume] of roll) play('drum', key, at, 6, volume, Math.sin(at * 7) * 0.31)
    play('brush', 58, 8.77, 7, 0.187, 0.1)
    events.sort((a, b) => a.at - b.at)
    return { events, span }
  }
  const strong = phrase === 2 || fury
  const breath = [0.91, 0.96, 1, 0.87, 1.02, 1.06, 1, 0.83][i % 8]
  const bass = breath * (danger ? 0.425 : gallery ? 0.243 : 0.388)
  play('bow', chord[0], 0, units * 1.15, bass, -0.23)
  play('bow', chord[3], 0.18, units * 1.1, bass * 0.69, 0.49)
  if (!gallery && (strong || town || i % 4 === 1))
    play('bow', chord[4], 0.63, units * 0.98, bass * 0.48, -0.57)

  if (escort) {
    play('qin', chord[0], 0, 16, 0.61, -0.11)
    play('qin', chord[3], 0.41, 12, 0.464, -0.37)
    play('bow', chord[1], 2, 9, 0.281, 0.07)
    if (!cadence) {
      play('qin', chord[2], 8, 8, 0.512, -0.33)
      play('qin', chord[4], 10.16, 9, 0.318, 0.32)
    }
    if (short) play('bow', chord[4], 6, 12, 0.303, 0.26)
  } else if (!danger) {
    // 琴的散音和按音散在箫的长音与呼吸之间。四句中最后一句收住拨弦。
    const patterns = [
      [0, 2, 0.28, 3, 0.57, 4, 6, 3, 11.5, 4, 14, 3],
      [0, 2, 3, 4, 6, 3, 9, 2, 12.5, 3, 14, 4],
      [0, 2, 1.8, 3, 4, 4, 7, 5, 10.1, 3, 13.95, 2],
      [0, 2, 4, 3, 6, 4, 10, 3],
    ]
    const pattern = patterns[(i + (alternate ? 2 : 0)) % 4]
    for (let n = 0; n < pattern.length; n += 2) {
      const key = pattern[n + 1],
        position = pattern[n]
      if ((cadence && position >= 6) || (gallery && position > 9)) continue
      const gain = key === 2 ? 0.67 : 0.39 + 0.113 * Math.sin(7 * n + bar)
      play('qin', chord[key], position, 13, gain, -0.43, key === 4 && i % 3 === 0 ? -107 : 0)
    }
    if (pickup || i % 4 === 2) play('qin', chord[0], 0, 17, 0.609, 0.11)
    if (i % 8 === 0 || i % 8 === 5) play('bell', i % 8 === 0 ? chord[2] : chord[4], 0.27, 25, 0.351, 0.59)
    if ((short && !cadence) || (town && i % 4 === 1)) {
      for (let j = 0; j < 3; j++)
        play('pipa', chord[3 + j] + (gallery ? 0 : 12), 12 + j * 1.36, 7, 0.21 + j * 0.06, 0.33)
    }
    if (town && !short) {
      play('drum', 43, 0, 9, 0.21, 0.08)
      play('pipa', chord[4] + 12, 6.12, 6, 0.223, 0.55)
      play('pipa', chord[5] + 12, 7.88, 7, 0.165, 0.43)
      if (pickup) play('bell', chord[4] + 12, 4, 10, 0.258, -0.35)
    }
    if (cadence && !town && !gallery) play('brush', 58, units - 2.6, 9, 0.094, 0.21)
  } else {
    const group = boss ? 3 : 4
    // 下拍鼓心与弦乐短弓错落，留出整拍呼吸。双臂破甲后才有连续的轮指。
    const beat = drums[(fury ? 8 : boss ? 4 : 0) + ((i + (alternate ? 1 : 0)) % 4)]
    const force = fury ? 1.285 : boss ? 1.21 : 1.01
    for (let k = 0; k < beat.length; k++) {
      if (cadence && k > group * 2) break
      const n = beat[k]
      if (n === 'D' || n === 'd')
        play('drum', n === 'D' ? (fury ? 32 : 36) : 38, k, 11, (n === 'D' ? 0.94 : 0.62) * force, -0.07)
      else if (n === 'm' || n === 't')
        play('drum', n === 'm' ? 43 : 47, k, 6, (n === 'm' ? 0.55 : 0.39) * force, 0.27)
      else if (n === 'R' || n === 'r')
        play('rim', n === 'R' ? 59 : 65, k, 4, (n === 'R' ? 0.228 : 0.149) * force, -0.52)
    }
    for (let g = 0; g < 4; g++) {
      if (cadence && g > 1) break
      const root = g % 2 === 0 ? 2 : 3
      play('bow', chord[root] - 12, g * group, group * 0.73, 0.435, g % 2 ? 0.24 : -0.28)
      if (fury) play('bow', chord[1] - 12, g * group + 1.31, 1.36, 0.412, 0.08)
      if (!boss || fury || g !== 1) play('pipa', chord[root], g * group, group * 1.2, 0.52, -0.4, 14)
      if ((g !== 2 || strong) && (!boss || fury || g === 3))
        play('pipa', chord[4], g * group + group - 1, group * 0.96, 0.248, 0.35)
      if (fury && (g === 2 || i % 4 === 2)) {
        for (let j = 1; j <= 4; j++)
          play('pipa', chord[4], g * group + j * 0.55, 1.72, j % 2 ? 0.243 : 0.193, -0.37, j % 2 ? -21 : 12)
      }
    }
    if (pickup && boss) {
      play('bell', 38, 0, units * 2, 0.63, 0.11)
      play('bell', 50, 0.42, units * 1.5, 0.502, -0.23)
    }
    if (short) play('brush', fury ? 64 : 60, units - 0.48 / pulse, 8, 0.178, -0.29)
  }

  // 弦上主句，竹管答句；回城把原来的五度悬念展开到相对大调。
  const usePluck: Record<SceneMusic, boolean> = {
    gallery: phrase !== 2,
    escort: phrase === 0,
    beast: i < 8,
    fury: false,
    combat: i % 8 < 2,
    road: phrase === (alternate ? 0 : 1),
    town: phrase === (alternate ? 2 : 1),
  }
  const plucked = usePluck[scene]
  const lead: Voice = plucked ? (gallery || escort ? 'qin' : 'pipa') : 'xiao'
  const gain = breath * (gallery ? 0.535 : danger ? 0.422 : town ? 0.601 : 0.578)
  let pos = 0,
    joined = false
  for (const token of book.melody[i].split(' ')) {
    const grace = token[0] === '~',
      symbol = token[grace ? 1 : 0],
      value = Number(token.slice(grace ? 2 : 1))
    if (symbol !== '-') {
      const midi = pitches[symbol],
        note = midi - (gallery && plucked ? 12 : 0)
      const weight = value < 2 ? 0.61 : value < 3 ? 0.83 : 1
      const slide = grace ? -165 : plucked ? 13 : joined ? 0 : -27
      const flick =
        !plucked && !grace && value >= 4 && (i + pos) % 5 === 1 && !cadence
          ? midi === 64 || midi === 69
            ? 102
            : 196
          : 0
      play(
        lead,
        note,
        pos,
        plucked ? value + 5 : value + Math.min(0.089 / pulse, value * 0.29),
        gain * weight * (plucked ? 1.26 : 1),
        0.12,
        slide,
        flick
      )
      if (!gallery && value >= 4 && (pickup || grace || fury || escort)) {
        play(plucked ? 'bow' : 'qin', midi - 12, pos + 0.13, value + 1.5, 0.322, 0.35)
      }
      if (value >= 5 && lead === 'pipa') {
        for (let n = 0; n < 5; n++)
          play('pipa', note, pos + 1 + n * 0.56, 2.66, 0.356 - n * 0.04, -0.12, n % 2 ? 14 : -13)
      }
    }
    joined = symbol !== '-'
    pos += value
  }
  events.sort((a, b) => a.at - b.at)
  return { events, span }
}

export class Score {
  private ensemble: Orchestra
  private ready = false
  private turning = false
  private scene?: SceneMusic
  private bus?: GainNode
  private progress = { road: 0, combat: 0, beast: 0, fury: 0, escort: 0, town: 0, gallery: 0 }
  private next = 0
  private downbeat = 0
  private last = 0
  private events: Note[] = []
  private pending: { node: AudioBufferSourceNode; at: number }[] = []
  constructor(
    private ctx: BaseAudioContext,
    output: GainNode
  ) {
    this.ensemble = new Orchestra(ctx, output)
  }
  async warm() {
    await this.ensemble.warm()
    this.ready = true
  }
  impact(strong: boolean) {
    this.ensemble.hit(strong)
  }
  stop() {
    const now = this.ctx.currentTime
    // 切换场景时，已响起的音允许自然衰减，只撤销预排尚未奏出的音，避免两个下拍同时砸下。
    this.bus?.gain.setTargetAtTime(0, now, 0.157)
    for (const cue of this.pending) if (cue.at > now) cue.node.stop(now)
    if (this.scene && this.downbeat > now) this.progress[this.scene]--
    this.pending.length = 0
    this.scene = undefined
    this.turning = false
    this.events.length = 0
  }
  // 只在裂甲转断索时奏一次。最终俯身仍保留静默，等待玩家落下最后一剑。
  transition() {
    const now = this.ctx.currentTime
    if (!this.turning) {
      if (this.scene !== 'beast') return false
      this.stop()
      this.turning = true
      this.bus = this.ensemble.take()
      this.events = measure('fury', 0, now + 0.019, true).events
    }
    this.schedule(now)
    return true
  }
  update(scene: SceneMusic) {
    if (!this.ready) return
    const now = this.ctx.currentTime
    if (this.scene !== scene || now - this.last > 0.59) {
      this.stop()
      this.scene = scene
      this.bus = this.ensemble.take()
      this.next = now + 0.045
    }
    this.last = now
    // 以音频时钟为准预排四分之一秒，不把乐曲速度绑在画面帧率上。
    const until = now + 0.245
    if (this.next <= until) {
      this.downbeat = this.next
      const { events, span } = measure(scene, this.progress[scene]++, this.next)
      this.events.push(...events)
      this.next += span
    }
    this.schedule(now)
  }
  private schedule(now: number) {
    while (this.pending.length && this.pending[0].at <= now) this.pending.shift()
    while (this.events.length && this.events[0].at <= now + 0.245) {
      const { voice, midi, at, duration, gain, pan, slide, flick } = this.events.shift()!
      const node = this.ensemble.play(
        this.bus!,
        voice,
        midi,
        Math.max(now, at),
        duration,
        gain,
        pan,
        slide,
        flick
      )
      if (at > now) this.pending.push({ node, at })
    }
  }
}
