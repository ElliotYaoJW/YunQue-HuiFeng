// 靴跟初撞、前掌落地、皮革与地面的短暂摩擦。给每一次落脚一个紧实的起点。
// 只在音频解锁时预制短采样。播放时做轻微变速和声像交替，避免在动画线程循环生成噪声。
function strike(ctx: BaseAudioContext, wood: boolean, variation: number) {
  const rate = 24000
  const clip = ctx.createBuffer(1, Math.floor(rate * 0.227), rate)
  const a = clip.getChannelData(0)
  let seed = 867143 + variation * 479 + Number(wood) * 257
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  const { sin, exp, PI, max } = Math
  let low = 0,
    mid = 0,
    top = 0,
    mem = 0
  const strikeAt = 0.059 + 0.011 * noise()
  const f = (wood ? 139 : 91) * (1 + 0.092 * noise())
  const board = wood ? 327 + 16 * noise() : 518 + 47 * noise()
  for (let j = 0; j < a.length; j++) {
    const t = j / rate
    const x = noise()
    low += 0.049 * (x - low)
    mid += 0.187 * (x - mid)
    top += 0.568 * (x - top)
    mem += 0.019 * (low - mem)
    const body = low - mem
    const sole = mid - low
    const sand = top - mid
    const hit = (1 - exp(-t * 655)) * exp(-t * 41)
    const dt = max(t - strikeAt, 0)
    const roll = (1 - exp(-dt * 442)) * exp(-dt * 39)
    const grain = (1 - exp(-t * 86)) * exp(-t * 21)
    const pulse = sin(2 * PI * (t * f + 0.38 * (1 - exp(-t * 110))))
    const tap = sin(2 * PI * board * t) + 0.58 * sin(2 * PI * board * t * 1.546)
    const hollow = wood ? 0.044 * sin(2 * PI * t * f * 1.376) * (1 - exp(-t * 211)) * exp(-t * 20) : 0
    a[j] =
      (0.379 * body + 0.025 * sole + 0.016 * sand + 0.105 * pulse) * hit +
      (0.202 * body + 0.049 * sole + 0.008 * sand) * roll +
      (0.052 * sole + 0.015 * sand) * grain +
      (wood ? 0.041 : 0.008) * tap * (hit + 0.37 * roll) +
      hollow
  }
  return clip
}

export class Footfalls {
  private samples: AudioBuffer[]
  private index = 0
  constructor(
    private ctx: AudioContext,
    private fx: GainNode,
    private stereo: StereoPannerNode[]
  ) {
    this.samples = Array.from({ length: 8 }, (_, i) => strike(ctx, i >= 4, i % 4))
  }
  land(speed: number, wood: boolean) {
    const run = Math.min(1, Math.max(0, (speed - 1.44) / 3.84))
    const n = this.index++
    const source = this.ctx.createBufferSource()
    const gain = this.ctx.createGain()
    const variation = (n + Math.floor(n / 5)) % 4
    source.buffer = this.samples[variation + (wood ? 4 : 0)]
    source.playbackRate.value = 0.906 + 0.216 * run + 0.048 * Math.sin(1.63 * n)
    gain.gain.value = (0.91 + 0.41 * run) * (n % 2 ? 0.91 : 1)
    source.connect(gain).connect(this.stereo[n % 2 === 0 ? 5 : 7] ?? this.fx)
    source.start(this.ctx.currentTime)
  }
}
