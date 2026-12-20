// 只在解锁声音后制作小型音色库。所有音色都从振动、气流或敲击生成，不经网络取样。
export type Voice = 'qin' | 'pipa' | 'ruan' | 'xiao' | 'bow' | 'drum' | 'rim' | 'bell' | 'brush'
const keys: Record<Voice, number[]> = {
  qin: [38, 50, 62],
  pipa: [57, 69],
  ruan: [57, 69],
  xiao: [62, 72],
  bow: [41, 53, 65],
  drum: [38],
  rim: [62],
  bell: [50],
  brush: [60],
}
const rate = 32000,
  tau = 2 * Math.PI
const level = 0.774
const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const length: Record<Voice, number> = {
  qin: 3.7,
  pipa: 2.3,
  ruan: 2.37,
  xiao: 4.6,
  bow: 5.7,
  drum: 2.1,
  rim: 0.58,
  bell: 6.6,
  brush: 1.36,
}

function noise(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 - 1
}

// 二阶递推求一个带独立衰减时间的振动模态。高频先散去，留低频和琴腔共鸣。
function mode(out: Float32Array, hz: number, gain: number, decay: number, phase = 0) {
  if (hz >= rate * 0.43) return
  const angle = (tau * hz) / rate,
    loss = Math.exp(-1 / (rate * decay))
  const a = 2 * Math.cos(angle) * loss,
    b = loss * loss
  const end = Math.min(out.length, Math.ceil(rate * decay * 7.5))
  let x = Math.sin(phase) * gain,
    y = (Math.sin(phase - angle) * gain) / loss
  for (let i = 0; i < end; i++) {
    out[i] += x
    const z = a * x - b * y
    y = x
    x = z
  }
}

function plucked(out: Float32Array, base: number, voice: 'qin' | 'pipa' | 'ruan') {
  const hz = frequency(base),
    rand = noise(911 * base)
  const bright = voice === 'pipa',
    round = voice === 'ruan'
  const scale = (bright ? 0.67 : round ? 0.75 : 1.07) * Math.pow(156 / hz, 0.43)
  for (let k = 1; k <= 32; k++) {
    const partial = hz * k * Math.sqrt(1 + (bright ? 0.000083 : 0.000027) * (k * k - 1))
    const touch = Math.sin(Math.PI * k * (bright ? 0.132 : round ? 0.17 : 0.227))
    // 群战换成更靠弦心的拨法与短促的阮声，给金铁交锋留出高频。
    const mass = k ** (bright ? -0.89 : -1.1) / (round ? 1 + (partial / 2400) ** 2 : 1)
    const amp = mass * touch * (1 + rand() * 0.27) * (bright ? 1.95 : 1.48)
    const decay = scale / (1 + k * (bright ? 0.19 : 0.245) + k * k * 0.009)
    const phase = k * 0.91 + 0.49 * rand()
    mode(out, partial, amp, decay, phase)
    mode(out, partial * 1.00131, amp * 0.31, decay * 1.19, phase + 0.34)
  }
  ;[118, 214, 401, 532, 725, 1040, 2140, 3860].forEach((f, i) => {
    mode(
      out,
      f * (bright ? 1.4 : 1),
      (0.13 + rand() * 0.051) / (1 + i * 0.32),
      0.061 / (1 + i * 0.38),
      rand() * 3
    )
  })
  // 指腹先压弦，再听见指甲离弦的清脆短响。
  let last = 0
  for (let i = 0; i < rate * 0.095; i++) {
    const t = i / rate,
      s = rand()
    out[i] += (s - last * 0.47) * (bright ? 0.129 : 0.083) * Math.exp(-t / 0.013)
    last = s
  }
}

// 合奏各弓有独立弦长、揉弦频率和弓压。小波表按常见弦乐共鸣区配重。
function bowed(out: Float32Array, base: number) {
  const rand = noise(base * 5431),
    hz = frequency(base),
    size = 1024
  for (const cents of [-11, -6, -2, 3, 7, 11]) {
    const table = new Float32Array(size + 1)
    for (let h = 1; h <= Math.min(36, Math.floor(7800 / hz)); h++) {
      const f = h * hz
      const peak = (c: number, w: number) => 1 / (1 + ((f - c) / w) ** 2)
      const body = 0.43 + 0.6 * peak(270, 90) + 0.72 * peak(524, 137) + 0.28 * peak(2200, 480)
      const amp = (body * (1 + rand() * 0.35)) / h ** 1.14,
        phase = rand() * Math.PI,
        step = (tau * h) / size,
        factor = 2 * Math.cos(step)
      let x = Math.sin(phase) * amp,
        y = Math.sin(phase - step) * amp
      for (let i = 0; i < size; i++) {
        table[i] += x
        const z = factor * x - y
        y = x
        x = z
      }
    }
    table[size] = table[0]
    const step = (hz * 2 ** (cents / 1200) * size) / rate
    const vibrato = (tau * (5.28 + rand() * 0.58)) / rate,
      offset = rand() * 3
    const drift = (tau * (0.43 + rand() * 0.23)) / rate
    let pos = (rand() + 1) * size * 0.5
    // 揉弦低于 6 Hz，控制信号每毫秒算一次即可，不用每个采样点都取三角函数。
    for (let i = 0; i < out.length; i += 32) {
      const end = Math.min(out.length, i + 32),
        pressure = Math.sin(i * drift + offset)
      const increment = step * (1 + 0.0023 * pressure + 0.0057 * Math.sin(i * vibrato + pressure + offset))
      for (let k = i; k < end; k++) {
        const j = pos | 0
        out[k] += (table[j] + (table[j + 1] - table[j]) * (pos - j)) * (1 + 0.16 * pressure)
        pos += increment
        if (pos >= size) pos -= size
      }
    }
  }
}

function bamboo(out: Float32Array, base: number) {
  const rand = noise(base * 319),
    step = (tau * frequency(base)) / rate
  let phase = 0,
    air = 0,
    low = 0,
    high = 0,
    wobble = 0,
    vib = 0,
    pressure = 0,
    onset = 0.315
  const fall = Math.exp(-1 / (0.047 * rate))
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    const wind = rand()
    // 嘴唇处的射流既有气声也会扰动基频。揉音迟于舌头起音，避免短音都带颤音。
    high += (wind - high) * 0.479
    low += (high - low) * 0.247
    air += (wind - air) * 0.021
    wobble += (wind - wobble) * 0.0024
    if ((i & 31) === 0) {
      vib = Math.sin(32.9 * t + 0.57 * Math.sin(4.4 * t)) * Math.min(1, Math.max(0, (t - 0.21) * 2.5))
      pressure = 0.93 + 0.062 * Math.sin(8 * t) + 0.044 * vib
    }
    const breath = pressure + air * 0.18 + wobble * 0.51
    phase += step * (1 + 0.0089 * vib + air * 0.009 + wobble * 0.057)
    const s = Math.sin(phase),
      c = Math.cos(phase)
    const tone =
      s +
      (base < 68 ? 0.23 : 0.131) * 2 * s * c * breath * breath +
      0.092 * (3 - 4 * s * s) * s * breath +
      0.034 * 4 * s * c * (1 - 2 * s * s)
    const noiseGain = 0.142 + onset + 0.063 * s
    out[i] = breath * tone + noiseGain * (high - low) + air * 0.094
    onset *= fall
  }
}

function struck(out: Float32Array, voice: Voice, base: number) {
  const rand = noise(13527)
  if (voice === 'bell') {
    const hz = frequency(base)
    ;[0.501, 1, 1.193, 1.505, 2.011, 2.672, 3.059, 3.741, 4.21, 5.47, 6.68, 8.21, 11.65].forEach((r, i) => {
      const gain = [0.36, 0.8, 0.27, 0.27, 0.84, 0.455, 0.31, 0.36, 0.24, 0.26, 0.18, 0.149, 0.113][i]
      mode(out, hz * r, gain, 2.14 / (1 + i * 0.18), rand())
      mode(out, hz * r * 1.0046, gain * 0.53, 2.09 / (1 + i * 0.32), rand())
    })
    return
  }
  const stick = voice === 'rim',
    sweep = voice === 'brush'
  if (!sweep) {
    const hz = stick ? 428 : 79
    ;[1, 1.59, 2.13, 2.29, 2.65, 2.92, 3.16, 4.08, 5.24, 6.73, 8.49, 10.13, 12.7].forEach((r, i) => {
      mode(
        out,
        hz * r,
        (stick ? 0.37 : 0.8) / Math.pow(1 + i, 0.62),
        (stick ? 0.087 : 0.375) / (1 + i * 0.28),
        rand() * 2
      )
    })
    mode(out, stick ? 1023 : 141, 0.51, stick ? 0.057 : 0.056)
    if (!stick) {
      mode(out, 332, 0.38, 0.055)
      mode(out, 702, 0.27, 0.044)
      mode(out, 1438, 0.18, 0.027)
    }
  }
  let low = 0,
    mid = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate,
      s = rand()
    mid += (s - mid) * (sweep ? 0.73 : 0.41)
    low += (mid - low) * (sweep ? 0.41 : 0.086)
    if (sweep) out[i] = (mid - low) * Math.min(1, t * 2.11) ** 3 * Math.exp(-Math.max(0, t - 0.47) * 7)
    else {
      out[i] += (mid - low) * 0.94 * Math.exp(-t / 0.048) + s * 0.29 * Math.exp(-t / 0.011)
      if (!stick)
        out[i] += 0.88 * Math.sin(tau * (61 * t + 1.56 * (1 - Math.exp(-t * 74)))) * Math.exp(-t * 8)
    }
  }
}

function sample(ctx: BaseAudioContext, voice: Voice, base: number) {
  const buffer = ctx.createBuffer(1, Math.ceil(length[voice] * rate), rate),
    data = buffer.getChannelData(0)
  if (voice === 'bow') bowed(data, base)
  else if (voice === 'xiao') bamboo(data, base)
  else if (voice === 'qin' || voice === 'pipa' || voice === 'ruan') plucked(data, base, voice)
  else struck(data, voice, base)
  let peak = 0,
    power = 0
  const body = voice === 'brush' || voice === 'bow' ? data.length : Math.round(rate * 0.175)
  for (let i = 0; i < data.length; i++) {
    data[i] *= Math.min(1, i / 32, (data.length - i) / 1400)
    peak = Math.max(peak, Math.abs(data[i]))
    if (i < body) power += data[i] * data[i]
  }
  const gain = Math.min(0.89 / peak, 0.254 / Math.sqrt(power / body))
  for (let i = 0; i < data.length; i++) data[i] *= gain
  return buffer
}

// 近处石壁有清楚的早期反射，远处钟楼回声晚到且损失高频。每声道单独生成。
function hall(ctx: BaseAudioContext) {
  const sr = ctx.sampleRate
  const ir = ctx.createBuffer(2, Math.ceil(sr * 2.76), sr)
  for (let c = 0; c < 2; c++) {
    const rand = noise(331 + c * 9139)
    const d = ir.getChannelData(c)
    let decay = 1,
      smooth = 0,
      bass = 0,
      energy = 0
    const fall = Math.exp(-2.09 / sr)
    for (let i = Math.floor(0.034 * sr); i < d.length; i++) {
      const t = i / sr
      smooth += (rand() - smooth) * (0.53 / (1 + t * 2.06))
      bass += (smooth - bass) * 0.013
      d[i] = (smooth - bass) * decay * Math.min(1, (t - 0.034) * 11)
      decay *= fall
      energy += d[i] * d[i]
    }
    const normalize = 1 / Math.sqrt(energy)
    for (let i = 0; i < d.length; i++) d[i] *= normalize
    ;[0.029, 0.047, 0.073, 0.103, 0.181, 0.31].forEach((t, i) => {
      d[Math.round((t + 0.012 * rand()) * sr)] += (0.37 - i * 0.052) * (i % 2 ? -1 : 1)
    })
  }
  const room = ctx.createConvolver()
  room.normalize = false
  room.buffer = ir
  return room
}

export class Orchestra {
  private bank = new Map<string, AudioBuffer>()
  private field: GainNode
  private level: GainNode
  constructor(
    private ctx: BaseAudioContext,
    output: GainNode
  ) {
    const a = this.ctx
    this.field = a.createGain()
    this.level = a.createGain()
    this.level.gain.value = level
    this.field.connect(this.level).connect(output)
  }
  private buffer(voice: Voice, base: number) {
    const key = voice + base
    let b = this.bank.get(key)
    if (!b) {
      b = sample(this.ctx, voice, base)
      this.bank.set(key, b)
    }
    return b
  }
  async warm() {
    // 与音效解码并行，分帧生成，避免在第一次出招时制作鼓或拨弦音色。
    await new Promise((resolve) => setTimeout(resolve, 0))
    const mix = this.ctx.createGain()
    mix.gain.value = 0.429
    this.field.connect(hall(this.ctx)).connect(mix).connect(this.level)
    for (const voice of Object.keys(keys) as Voice[]) {
      for (const base of keys[voice]) {
        await new Promise((resolve) => setTimeout(resolve, 0))
        this.buffer(voice, base)
      }
    }
  }
  take() {
    const bus = this.ctx.createGain()
    bus.connect(this.field)
    return bus
  }
  hit(strong: boolean) {
    // 留出击中瞬间的空间，随后恢复。重复连击不会叠加衰减。
    const p = this.level.gain,
      now = this.ctx.currentTime
    p.cancelScheduledValues(now)
    p.setTargetAtTime(level * (strong ? 0.61 : 0.78), now, 0.009)
    p.setTargetAtTime(level, now + (strong ? 0.115 : 0.058), strong ? 0.22 : 0.144)
  }
  play(
    bus: GainNode,
    voice: Voice,
    midi: number,
    at: number,
    seconds: number,
    gain: number,
    pan: number,
    slide = 0,
    flick = 0
  ) {
    const a = this.ctx,
      bases = keys[voice]
    const base = bases.reduce((x, y) => (Math.abs(midi - x) < Math.abs(midi - y) ? x : y))
    const s = a.createBufferSource(),
      v = a.createGain(),
      seat = a.createStereoPanner()
    s.buffer = this.buffer(voice, base)
    s.playbackRate.value = 2 ** ((midi - base) / 12)
    s.connect(v).connect(seat).connect(bus)
    seat.pan.value = pan
    const wind = voice === 'xiao',
      arc = voice === 'bow'
    const joined = wind && slide === 0
    const offset = joined ? 0.137 + 0.03 * Math.sin(at) : 0
    const span = Math.min(seconds, (s.buffer.duration - offset) / s.playbackRate.value - 0.024)
    const p = v.gain
    p.setValueAtTime(0, at)
    if (wind || arc) {
      const attack = Math.min(span * 0.34, arc ? 0.69 : joined ? 0.035 : 0.079)
      p.linearRampToValueAtTime(gain * 0.91, at + attack)
      p.linearRampToValueAtTime(gain, at + span * 0.56)
      p.linearRampToValueAtTime(gain * 0.8, at + span * (joined ? 0.89 : 0.83))
      p.linearRampToValueAtTime(0, at + span)
      if (wind && span > 0.41) {
        if (flick && span > 0.57) {
          // 先点上方邻音再收回，连音时不重新喷气。
          const t = at + span * 0.56
          s.detune.setValueAtTime(0, t)
          s.detune.linearRampToValueAtTime(flick, t + 0.019)
          s.detune.setValueAtTime(flick, t + 0.044)
          s.detune.linearRampToValueAtTime(0, t + 0.069)
        }
        s.detune.setValueAtTime(0, at + span * 0.84)
        s.detune.linearRampToValueAtTime(-29, at + span)
      }
    } else {
      p.linearRampToValueAtTime(gain, at + 0.002)
      p.setValueAtTime(gain, at + Math.max(span * 0.7, span - 0.32))
      p.linearRampToValueAtTime(0, at + span)
    }
    if (voice === 'qin' && slide < 0 && span > 0.55) {
      // 散音之后再按弦上滑。此处故意保留听得见的起始音，再轻吟回落。
      s.detune.setValueAtTime(slide, at)
      s.detune.setValueAtTime(slide, at + 0.082)
      s.detune.linearRampToValueAtTime(14, at + 0.226)
      s.detune.linearRampToValueAtTime(-16, at + 0.304)
      s.detune.linearRampToValueAtTime(9, at + 0.423)
      s.detune.linearRampToValueAtTime(0, at + 0.51)
    } else if (slide) {
      s.detune.setValueAtTime(slide, at)
      s.detune.linearRampToValueAtTime(-slide * 0.061, at + Math.min(span * 0.28, wind ? 0.078 : 0.115))
      s.detune.linearRampToValueAtTime(0, at + Math.min(span * 0.44, 0.182))
    }
    s.start(at, offset)
    s.stop(at + span + 0.011)
    return s
  }
}
