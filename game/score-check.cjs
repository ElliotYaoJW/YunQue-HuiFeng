// 从游戏的音频入口录制立体声试听，同步验证解码、混音、场景切换与离线录制。
// 例如 node score-check.cjs ../movies/suite.wav。第二参可选下列片段，第三参为秒数。
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const assert = require('node:assert/strict')
const { gzipSync } = require('node:zlib')
const [, , file, track = 'suite', seconds, source = __dirname] = process.argv
const mix = [
  ['road', 6],
  ['combat', 5],
  ['road', 4],
  ['beast', 6],
  ['turn', 2.35],
  ['fury', 8],
  ['final', 2],
  ['escort', 4],
  ['quiet', 2],
  ['town', 6],
]
const programs = {
  // 在乐句末进入下一场景。末尾提早一个调度窗口停笔，让余音自然消散。
  suite: [
    ['road', 51.6992],
    ['combat', 16.55172],
    ['beast', 20],
    ['turn', 2.35],
    ['fury', 16],
    ['escort', 13.57183],
    ['town', 23.36],
    ['tail', 3.1],
  ],
  mix,
  stress: mix,
  steps: [
    ['stone', 3],
    ['run', 3],
    ['board', 3],
    ['wood', 3],
    ['quiet', 1.2],
  ],
  duel: [
    ['combat', 6],
    ['beast', 4],
    ['turn', 2.35],
    ['fury', 12],
    ['final', 2],
  ],
  control: [
    ['road', 3],
    ['mute', 2],
    ['road', 2],
    ['quiet', 2],
    ['town', 3],
    ['gallery', 3],
  ],
  road: [['road', 60]],
  combat: [['combat', 60]],
  beast: [['beast', 60]],
  fury: [['fury', 60]],
  escort: [['escort', 60]],
  town: [['town', 60]],
  gallery: [['gallery', 60]],
}
assert(file && /\.wav$/i.test(file) && Object.hasOwn(programs, track), '请指定 .wav 试听路径与曲段')
const program = programs[track]
if (seconds) {
  assert(program.length === 1 && +seconds > 0 && +seconds <= 360)
  program[0][1] = +seconds
}
// 配套组曲固定使用默认的 48 kHz。复核常见声卡采样率时设置 AUDIO_RATE。
const rate = Number(process.env.AUDIO_RATE || 48000)
assert([44100, 48000, 96000].includes(rate), 'AUDIO_RATE 只支持 44100、48000 和 96000')
async function render({ program, track, rate }) {
  const frames = program.reduce((n, [, t]) => n + Math.round(t * rate), 0)
  const render = new OfflineAudioContext(2, frames, rate)
  let stamp = 0,
    seed = 118
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  // 录制器同款时钟。游戏的 update 在每帧调度，混音仍然由浏览器 Web Audio 执行。
  const ctx = new Proxy(render, {
    get(a, k) {
      if (k === 'currentTime') return stamp
      if (k === 'state') return 'running'
      const val = a[k]
      return typeof val === 'function' ? val.bind(a) : val
    },
  })
  window.AudioContext = function () {
    return ctx
  }
  const sound = new ScoreTest.Sound()
  if (track === 'steps') sound.volume(0.67, 0)
  const begin = performance.now()
  await sound.unlock()
  const unlockedMs = performance.now() - begin
  const master = track === 'stress' ? 1 : track === 'suite' ? 0.88 : 0.67,
    song = track === 'stress' ? 1 : track === 'suite' ? 0.64 : 0.44
  const feet = track === 'steps'
  sound.volume(master, feet ? 0 : song)
  const inGame = track === 'mix' || track === 'stress'
  if (!inGame) sound.ambientAt = Infinity
  const costs = []
  let start = 0
  for (const [name, duration] of program) {
    stamp = start
    const beast = ['beast', 'turn', 'fury', 'final'].includes(name),
      fighting = beast || name === 'combat'
    if (track === 'control') sound.volume(master, name === 'mute' ? 0 : song)
    if (name === 'tail') break
    for (let i = 0; i < Math.round(duration * 60); i++) {
      stamp = start + i / 60
      const before = performance.now()
      const sprint = name === 'run' || name === 'wood'
      if (name === 'gallery') sound.gallery()
      else
        sound.update(
          fighting,
          beast,
          name === 'escort' ? 'escort' : name === 'town',
          feet ? (sprint ? 5.28 : 1.62) : inGame ? 3.2 : 0,
          name === 'quiet' || name === 'turn' || name === 'final',
          name === 'board' || name === 'wood',
          Math.floor((feet ? 5 + i : i) / (feet && !sprint ? 28 : 20)),
          beast && name !== 'beast' ? 2 : 1
        )
      if (inGame && name === 'escort' && i % 40 === 20) sound.event({ what: 'rollCart' })
      if (inGame && i === 0 && name === 'turn') sound.event({ what: 'phase' })
      if (inGame && fighting && name !== 'turn' && name !== 'final') {
        if (i % 50 === 0) sound.event({ what: 'swing', style: 'heavy' })
        if (i % 50 === 14) sound.event({ what: 'contact', style: i % 100 === 14 ? 'heavy' : 'armor' })
        if (i === 91) sound.event({ what: 'perfect' })
        if (track === 'stress') {
          if (i === 114) sound.event({ what: 'contact', style: 'break' }, false, 0.49)
          if (i === 164) sound.event({ what: 'contact', style: 'heavy' }, false, -0.5)
          if (i === 207) sound.event({ what: 'ultimate' })
        }
      }
      costs.push(performance.now() - before)
    }
    start += duration
  }
  const queued = performance.now()
  const result = await render.startRendering()
  const renderedMs = performance.now() - queued
  const report = []
  let offset = 0
  const pair = [result.getChannelData(0), result.getChannelData(1)]
  const pcm = new Int16Array(frames * 2)
  const db = (x) => Math.round(200 * Math.log10(Math.max(1e-7, x))) / 10
  for (const [name, duration] of program) {
    const count = Math.round(rate * duration)
    let peak = 0,
      e = 0,
      side = 0,
      tail = 0
    for (let i = offset; i < offset + count; i++) {
      for (let c = 0; c < 2; c++) {
        const v = pair[c][i]
        if (!Number.isFinite(v)) throw Error('非法音频采样')
        peak = Math.max(peak, Math.abs(v))
        e += v * v
        if (i >= offset + count - rate * 0.3) tail += v * v
        pcm[2 * i + c] = Math.round(Math.max(-1, Math.min(1, v)) * 32767)
      }
      side += (pair[0][i] - pair[1][i]) ** 2
    }
    report.push({
      name,
      seconds: duration,
      peak: db(peak),
      rms: db(Math.sqrt(e / (count * 2))),
      tail: db(Math.sqrt(tail / (rate * 0.6))),
      side: db(Math.sqrt(side / count) / 2),
    })
    offset += count
  }
  costs.sort((a, b) => a - b)
  const bytes = new Uint8Array(pcm.buffer)
  window.chunk = (i) => btoa(String.fromCharCode(...bytes.subarray(i, i + 32768)))
  return {
    frames,
    unlockedMs,
    renderedMs,
    updateP99: costs[Math.floor(costs.length * 0.99)],
    updateMax: costs.at(-1),
    queueMs: queued - begin - unlockedMs,
    clips: Object.keys(sound.clips).sort(),
    report,
  }
}
function header(bytes) {
  const b = Buffer.alloc(44)
  b.write('RIFF')
  b.writeUInt32LE(bytes + 36, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(2, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 4, 28)
  b.writeUInt16LE(4, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(bytes, 40)
  return b
}
;(async () => {
  const {
    outputFiles: [bundle],
  } = await esbuild.build({
    entryPoints: [path.resolve(source, 'audio.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'ScoreTest',
    target: 'es2022',
    minify: true,
    loader: { '.wav': 'binary' },
  })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage()
    page.on('pageerror', (e) => console.error(e))
    await page.addScriptTag({ content: bundle.text })
    const stats = await page.evaluate(render, { program, track, rate })
    console.log({ rate, audioBytes: bundle.contents.length, gzipBytes: gzipSync(bundle.contents).length, ...stats })
    assert.deepEqual(stats.clips, ['armor', 'break', 'light', 'miss', 'ult'])
    const n = stats.frames * 4
    const fd = fs.openSync(file, 'w')
    try {
      fs.writeSync(fd, header(n))
      for (let i = 0; i < n; i += 32768 * 64) {
        const chunks = await page.evaluate(
          ({ i, n }) => {
            const out = []
            for (let j = i; j < Math.min(i + 32768 * 64, n); j += 32768) out.push(window.chunk(j))
            return out
          },
          { i, n }
        )
        for (const chunk of chunks) fs.writeSync(fd, Buffer.from(chunk, 'base64'))
      }
    } finally {
      fs.closeSync(fd)
    }
    assert.equal(fs.statSync(file).size, n + 44)
    for (const stage of stats.report) {
      assert(stage.peak < 0, '音频削波')
      if (['quiet', 'mute', 'tail', 'final'].includes(stage.name)) assert(stage.tail < -70, '静音残留')
      else if (stage.seconds > 2) {
        assert(stage.rms > -56, '未输出配乐')
        if (source === __dirname) assert(stage.side > -70, '声场退化为单声道')
      }
    }
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
