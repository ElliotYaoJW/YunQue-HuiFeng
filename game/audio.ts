import type { Effect } from './core'
import { Score } from './score'
import { Footfalls } from './steps'
import { resource } from './resources'
import miss from './audio/miss.wav'
import light from './audio/light.wav'
import armor from './audio/armor.wav'
import crack from './audio/break.wav'
import ult from './audio/finisher.wav'
const freq = (p: number) => 440 * 2 ** ((p - 69) / 12)
export class Sound {
  ctx?: AudioContext
  master?: GainNode
  music?: GainNode
  sfx?: GainNode
  noise?: AudioBuffer
  clips: Record<string, AudioBuffer> = {}
  private score?: Score
  level = 0.68
  song = 0.48
  lastFoot = 0
  private feet?: Footfalls
  ambientAt = 0
  quiet = false
  strings = new Map<number, AudioBuffer>()
  lanes: StereoPannerNode[] = []
  private output?: AudioNode
  // 同一声源的风声、基音和金属泛音共用声像，避免每个谐波都新建空间节点。
  private get bus() {
    return this.output || this.sfx!
  }
  async unlock() {
    if (!window.AudioContext) return
    if (this.ctx) {
      await this.ctx.resume().catch(() => {})
      return
    }
    const a = (this.ctx = new AudioContext())
    const m = (this.master = a.createGain()),
      comp = a.createDynamicsCompressor()
    comp.threshold.value = -13
    comp.ratio.value = 5
    comp.attack.value = 0.004
    // 同一剑同时破甲、命中数个敌人时，瞬态可能越过压缩器。只软化高峰，不抹平普通刀声。
    // 波形映射器的输入限在 ±1，先缩到四分之一，曲线的直线段再等量还原。
    const reserve = a.createGain(),
      safety = a.createWaveShaper(),
      knee = 0.69,
      headroom = 0.225,
      curve = new Float32Array(4097)
    reserve.gain.value = 0.25
    for (let i = 0; i < curve.length; i++) {
      const x = (i - 2048) / 512
      curve[i] =
        Math.abs(x) <= knee
          ? x
          : Math.sign(x) * (knee + headroom * Math.tanh((Math.abs(x) - knee) / headroom))
    }
    safety.curve = curve
    m.connect(comp).connect(reserve).connect(safety).connect(a.destination)
    const song = (this.music = a.createGain()),
      fx = (this.sfx = a.createGain())
    // 解锁第一帧就采用已保存的音量。第一次调用 setTargetAtTime 会从节点默认的 1 开始。
    m.gain.value = this.level
    song.gain.value = this.quiet ? 0 : this.song
    song.connect(m)
    fx.connect(m)
    if (a.createStereoPanner) {
      this.lanes = Array.from({ length: 13 }, (_, i) => {
        const lane = a.createStereoPanner()
        lane.pan.value = (i - 6) * 0.114
        lane.connect(fx)
        return lane
      })
    }
    this.feet = new Footfalls(a, fx, this.lanes)
    const score = (this.score = new Score(a, song))
    const noise = (this.noise = a.createBuffer(1, a.sampleRate * 2, a.sampleRate))
    const arr = noise.getChannelData(0)
    for (let i = 0; i < arr.length; i++) arr[i] = Math.random() * 2 - 1
    this.volume(this.level, this.song)
    await Promise.all([
      score.warm(),
      ...Object.entries({ miss, light, armor, break: crack, ult }).map(async ([key, data]) => {
        // 解码会转移输入缓冲区。离线包中的原始声音还要供录制器和后续音频上下文使用。
        const bytes = await resource(data)
        this.clips[key] = await a.decodeAudioData(typeof data === 'string' ? bytes : bytes.slice(0))
      }),
    ])
  }
  volume(master: number, music: number) {
    this.level = master
    this.song = music
    if (this.ctx) {
      this.master!.gain.setTargetAtTime(master, this.ctx.currentTime, 0.028)
      this.music!.gain.setTargetAtTime(this.quiet ? 0 : music, this.ctx.currentTime, 0.03)
    }
  }
  clip(k: string, g = 1, rate = 1) {
    if (!this.ctx || !this.clips[k]) return
    const a = this.ctx,
      s = a.createBufferSource(),
      v = a.createGain()
    s.buffer = this.clips[k]
    s.playbackRate.value = rate
    v.gain.value = g
    // 草样开头含 180 ms 挥剑声，实战在按键时单独生成风切，只从接触瞬间播放材质层。
    s.connect(v).connect(this.bus)
    s.start(a.currentTime, k === 'ult' || k === 'miss' ? 0 : 0.175)
  }
  tone(
    hz: number,
    d: number,
    g: number,
    end = hz,
    delay = 0,
    type: OscillatorType = 'sine',
    music = false,
    rise = 0.006
  ) {
    if (!this.ctx) return
    const a = this.ctx,
      t = a.currentTime + delay,
      o = a.createOscillator(),
      v = a.createGain()
    o.type = type
    o.frequency.setValueAtTime(hz, t)
    o.frequency.exponentialRampToValueAtTime(end, t + d)
    v.gain.setValueAtTime(0.00001, t)
    v.gain.linearRampToValueAtTime(g, t + rise)
    v.gain.exponentialRampToValueAtTime(0.00001, t + rise + d)
    o.connect(v).connect(music ? this.music! : this.bus)
    o.start(t)
    o.stop(t + rise + d + 0.02)
  }
  rustle(hz: number, end: number, d: number, g: number, delay = 0, music = false) {
    if (!this.ctx) return
    const a = this.ctx,
      t = a.currentTime + delay,
      s = a.createBufferSource(),
      b = a.createBiquadFilter(),
      v = a.createGain()
    s.buffer = this.noise!
    b.type = 'bandpass'
    b.Q.value = 1
    b.frequency.setValueAtTime(hz, t)
    b.frequency.exponentialRampToValueAtTime(end, t + d)
    v.gain.setValueAtTime(0, t)
    v.gain.linearRampToValueAtTime(g, t + 0.06)
    v.gain.exponentialRampToValueAtTime(0.00001, t + d + 0.06)
    s.connect(b)
      .connect(v)
      .connect(music ? this.music! : this.bus)
    s.start(t)
    s.stop(t + d + 0.08)
  }
  bell(p: number, g: number, delay = 0) {
    ;[1, 2.03, 2.77, 4.09, 5.43, 6.84].forEach((n, i) =>
      this.tone(p * n, 4.4 - i * 0.56, g / (i + 1), p * n * 0.998, delay)
    )
  }
  // 将短促拨弦噪声送进带损耗的延迟环。以每个音高的采样周期为单位缓存，避免实时分配大量振荡器。
  pluck(note: number, gain: number, delay = 0) {
    if (!this.ctx) return
    const ctx = this.ctx,
      hz = freq(note),
      n = Math.round(ctx.sampleRate / hz - 0.5)
    let buffer = this.strings.get(note)
    if (!buffer) {
      buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const a = buffer.getChannelData(0)
      for (let i = 0; i < n; i++)
        a[i] =
          0.55 * Math.sin((i * 2 * Math.PI) / n) +
          0.28 * Math.sin((i * 6 * Math.PI) / n) +
          (Math.random() - 0.5) * 0.74
      for (let i = n; i < a.length; i++) a[i] = 0.4935 * (a[i - n] + a[Math.max(0, i - n - 1)])
      this.strings.set(note, buffer)
    }
    const v = ctx.createGain(),
      s = ctx.createBufferSource(),
      t = ctx.currentTime + delay
    s.buffer = buffer
    s.playbackRate.value = (hz * (n + 0.5)) / ctx.sampleRate
    v.gain.value = gain
    v.gain.setValueAtTime(gain, t)
    v.gain.exponentialRampToValueAtTime(0.001, t + 1.88)
    s.connect(v).connect(this.music!)
    s.start(t)
  }
  hush(value: boolean) {
    if (!this.ctx || value === this.quiet) return
    this.quiet = value
    if (value) this.score?.stop()
    this.music!.gain.setTargetAtTime(value ? 0 : this.song, this.ctx.currentTime, 0.1)
  }
  event(e: Effect, bell = false, pan = 0) {
    this.output = this.lanes[Math.round(6 + 6 * Math.max(-1, Math.min(1, pan)))]
    try {
      this.voice(e, bell)
    } finally {
      this.output = undefined
    }
  }
  private voice(e: Effect, bell: boolean) {
    if (!this.ctx) return
    const k = e.what
    if (k === 'contact' || k === 'ultimate' || k === 'sever' || k === 'shatter') {
      this.score?.impact(k !== 'contact' || e.style === 'heavy' || e.style === 'break')
    }
    if (k === 'paperFlight') {
      this.rustle(2400, 450, 0.74, 0.177)
      this.rustle(1600, 4500, 0.39, 0.105, 0.17)
      this.bell(784, 0.041)
      this.bell(1046, 0.038, 0.23)
      return
    }
    if (k === 'breeze') {
      for (let i = 0; i < 3; i++) this.bell([987.8, 783.99, 659.26][i], 0.044, 0.174 * i)
      this.rustle(230, 1480, 0.78, 0.076)
      return
    }
    if (k === 'releaseBlade' || k === 'stowBlade') {
      const out = k === 'releaseBlade'
      this.rustle(out ? 690 : 3140, out ? 5300 : 315, out ? 0.18 : 0.37, 0.127, out ? 0 : 0.26)
      if (out) this.tone(1252, 0.48, 0.034, 1339, 0.057)
      else {
        this.tone(214, 0.112, 0.076, 114, 0.614)
        this.rustle(1224, 656, 0.131, 0.14, 0.597)
      }
      return
    }
    if (k === 'keened') {
      this.tone(782, 0.52, 0.059, 826)
      this.tone(1203, 0.35, 0.028, 1236, 0.029)
      this.rustle(4630, 820, 0.194, 0.08)
      return
    }
    if (k === 'whistle') {
      this.tone(263, 2.75, 0.113, 274, 0, 'sine', false, 0.38)
      this.tone(393, 2.63, 0.056, 407, 0.045, 'sine', false, 0.45)
      this.rustle(530, 220, 2.15, 0.073)
      return
    }
    if (k === 'distant') {
      this.bell(146.83, 0.092)
      this.tone(76, 2.95, 0.129, 73, 0.08)
      return
    }
    if (k === 'water' || k === 'splash') {
      const rise = k === 'water' ? 0.128 : 0.36
      this.rustle(1820, 130, 1.76, rise)
      this.rustle(540, 2700, 1.86, rise * 0.6, 0.28)
      for (let i = 0; i < 12; i++) this.tone(213 + Math.random() * 450, 0.18, 0.012, 1940, i * 0.083)
      return
    }
    if (k === 'teacup') {
      this.bell(1342, 0.026)
      this.tone(2460, 0.26, 0.014, 2310)
      return
    }
    if (k === 'forge') {
      this.clip('armor', 0.77, 0.83)
      this.bell(426, 0.055, 0.032)
      return
    }
    if (k === 'growl' || k === 'breath') {
      const loud = k === 'growl'
      this.rustle(138, 395, 0.95, loud ? 0.72 : 0.36)
      this.rustle(610, 84, 1.38, loud ? 0.66 : 0.38, 0.16)
      for (let i = 1; i < 6; i++)
        this.tone(69 * i, 1.42, 0.064 / i, 44 * i, 0.032 * i, 'triangle', false, 0.2)
      return
    }
    if (k === 'shatter') {
      this.clip('break', 1.08, 0.91)
      this.tone(133, 0.4, 0.32, 34)
      this.rustle(380, 91, 0.4, 0.25)
      this.bell(141, 0.067, 0.38)
      return
    }
    if (k === 'contact') {
      if (e.text === 'ult' && e.style !== 'break') return
      const pitch = 0.95 + Math.random() * 0.11
      const combo = e.style === 'heavy'
      const stone = e.source?.kind === 'lion',
        paper = e.source?.kind === 'kite' || e.source?.kind === 'lantern'
      this.clip(
        combo ? 'light' : e.style!,
        combo ? 1.03 : 0.93,
        pitch * (combo ? 0.76 : stone ? 0.8 : paper ? 1.23 : 1)
      )
      if (stone) {
        this.rustle(1090, 183, 0.31, 0.36)
        this.tone(139, 0.23, 0.214, 58)
      }
      if (paper) this.rustle(3200, 1000, 0.26, 0.28)
      if (combo || e.style === 'break') {
        this.tone(133, 0.26, 0.32, 34)
        this.rustle(380, 91, 0.4, 0.25)
      }
      return
    }
    if (k === 'ultimate' || k === 'sever') {
      this.clip('ult', 1)
      this.tone(99, 0.55, 0.19, 35, k === 'sever' ? 0.12 : 1.06)
      return
    }
    if (k === 'home') {
      this.bell(110, 0.4)
      this.tone(83, 5, 0.26, 78)
      this.rustle(210, 1500, 1.6, 0.2)
      return
    }
    if (k === 'complete') {
      ;[57, 60, 62, 69].forEach((tone, i) => this.pluck(tone, 0.22, 0.16 * i))
      return
    }
    if (k === 'guard') {
      this.bell(666, 0.14)
      this.clip('armor', 0.72, 1.5)
      return
    }
    if (k === 'charge' || k === 'draw') {
      this.tone(410, 0.36, 0.043, 890)
      this.rustle(400, 5800, 0.35, 0.14)
      return
    }
    if (k === 'swing') {
      const move = e.style
      if (move === 'light2' || move === 'launch') this.rustle(1860, 390, 0.218, 0.29)
      else if (move === 'light3' || move === 'counter' || move === 'riposte') {
        this.rustle(430, 3540, 0.234, 0.31)
        this.tone(343, 0.177, 0.046, 816, 0.046)
      } else if (move === 'heavy' || move === 'slam' || move === 'sweep') {
        this.rustle(375, 2390, 0.314, 0.35)
        this.rustle(1420, 161, 0.244, 0.26, 0.093)
      } else this.rustle(540, 2400, 0.21, 0.26)
      return
    }
    if (k === 'miss') {
      this.rustle(2500, 220, 0.18, 0.1)
      return
    }
    if (k === 'snap' || k === 'gears') {
      this.clip('armor', 0.65, 0.57)
      this.rustle(740, 200, 0.7, 0.34)
      return
    }
    if (k === 'perfect' || k === 'echo') {
      this.tone(618, 0.75, 0.085, 1125)
      this.rustle(3000, 220, 0.48, 0.23)
      if (bell) this.bell(884, 0.061)
      return
    }
    if (k === 'tick') {
      this.tone(913, 0.16, 0.1, 520)
      return
    }
    if (k === 'dash') {
      this.rustle(1200, 130, 0.23, 0.43)
      return
    }
    if (k === 'heal' || k === 'ready' || k === 'reward') {
      ;[523, 659, 784, 1046].forEach((n, i) => this.tone(n, 0.84, 0.061, n, 0.072 * i))
      return
    }
    if (k === 'tell') {
      const delay = Math.max(0.08, (e.source?.duration ?? 1.21) * 0.65 - 0.245)
      if (e.style === 'wave') {
        this.bell(299, 0.078)
        this.tone(103, 0.73, 0.14, 148)
        return
      }
      if (e.style === 'fire') {
        this.rustle(2840, 740, 0.36, 0.162)
        this.tone(435, 0.31, 0.041, 862, 0.11)
        return
      }
      if (e.style === 'crush') {
        this.tone(137, 0.57, 0.16, 46)
        this.tone(184, 0.48, 0.16, 55, 0.175)
        this.rustle(248, 835, 0.49, 0.235, 0.09)
        this.rustle(623, 162, 0.337, 0.34, delay)
        return
      }
      if (e.style === 'sweep') {
        this.rustle(1370, 3260, 0.514, 0.17)
        this.tone(312, 0.32, 0.036, 545)
      } else {
        this.rustle(170, 950, 0.43, 0.18)
        this.tone(188, 0.5, 0.09, 88)
      }
      if (e.source?.kind === 'smith') this.clip('armor', 0.28, 0.64)
      return
    }
    if (k === 'pain' || k === 'death') {
      this.tone(134, 0.42, 0.32, 29)
      this.rustle(1350, 82, 0.48, 0.51)
      return
    }
    if (k === 'wave' || k === 'phase') {
      this.bell(k === 'wave' ? 165 : 104, 0.21)
      this.rustle(310, 1330, 0.67, 0.28)
      return
    }
    if (k === 'rollCart') {
      this.tone(136, 0.32, 0.029, 73)
      this.rustle(264, 123, 0.38, 0.118)
      this.rustle(510, 220, 0.169, 0.068, 0.15)
      this.tone(311, 0.23, 0.012, 264, 0.04, 'triangle')
      return
    }
    if (k === 'rumble' || k === 'quake') {
      this.tone(137, 0.87, 0.39, 29)
      this.rustle(530, 48, 1, 0.82)
      return
    }
    if (k === 'fire' || k === 'ember' || k === 'enemyCut') this.rustle(1080, 180, 0.32, 0.33)
  }
  gallery() {
    if (this.ctx?.state !== 'running') return
    this.hush(false)
    this.score?.update('gallery')
  }
  update(
    fighting: boolean,
    chief: boolean,
    ending: boolean | 'escort',
    steps: number,
    silent = false,
    wood = false,
    landing = 0,
    phase = 1
  ) {
    if (!this.ctx || this.ctx.state !== 'running') return
    const a = this.ctx
    if (silent && chief && phase === 2 && this.score?.transition()) return
    this.hush(silent)
    if (silent) return
    const contact = this.lastFoot !== landing
    this.lastFoot = landing
    if (steps > 0.1 && contact) this.feet?.land(steps, wood)
    if (!fighting && a.currentTime > this.ambientAt) {
      this.ambientAt = a.currentTime + 3.1 + Math.random() * 3.32
      this.rustle(300, 980, 3.15, 0.033, 0, true)
      this.rustle(1350, 331, 2.58, 0.022, 0.63, true)
      if (ending === true) {
        this.tone(1481, 0.36, 0.017, 2800, 0.04, 'sine', true)
        this.tone(2136, 0.59, 0.025, 1622, 0.29, 'sine', true)
      }
    }
    if (ending) this.score?.update(ending === 'escort' ? 'escort' : 'town')
    else if (!fighting) this.score?.update('road')
    else this.score?.update(!chief ? 'combat' : phase >= 2 ? 'fury' : 'beast')
  }
}
