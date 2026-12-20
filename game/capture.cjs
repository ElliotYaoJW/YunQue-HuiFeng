// 只在测试构建使用。以固定步长从真实游戏画布逐帧导出，音轨由同一套 Web Audio 调度离线渲染。
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync, spawn } = require('node:child_process')
const fps = 60
const initAudio = async (duration) => {
  const { sound } = probe()
  const input = window.AudioContext
  const render = new OfflineAudioContext(2, Math.ceil(duration * 48000), 48000)
  const ctx = new Proxy(render, {
    get(a, k) {
      if (k === 'currentTime') return window.stamp
      if (k === 'state') return 'running'
      const val = a[k]
      return typeof val === 'function' ? val.bind(a) : val
    },
  })
  window.stamp = 0
  window.AudioContext = function () {
    return ctx
  }
  const audio = new sound.constructor()
  await audio.unlock()
  audio.volume(0.88, 0.48)
  Object.assign(sound, audio)
  window.AudioContext = input
  window.exportMix = async () => {
    const result = await render.startRendering(),
      n = result.length
    const l = result.getChannelData(0),
      r = result.getChannelData(1)
    const samples = new Int16Array(n * 2)
    for (let j = 0; j < n; j++) {
      samples[2 * j] = Math.max(-1, Math.min(1, l[j])) * 32767
      samples[2 * j + 1] = Math.max(-1, Math.min(1, r[j])) * 32767
    }
    const a = new Uint8Array(samples.buffer)
    const parts = []
    for (let i = 0; i < a.length; i += 32768) parts.push(String.fromCharCode(...a.subarray(i, i + 32768)))
    return btoa(parts.join(''))
  }
}
const walkLength = 22
// 头尾为同一段初始桥面的近景，中间只给实际按键。转身及刹停的时长不由镜头指定。
const startWalking = () => {
  const { w, g, pressed } = probe()
  const camera = w.camera.bind(w)
  const pass = w.film.render.bind(w.film)
  window.walkChecks = []
  const ease = (x) => {
    const t = Math.min(1, Math.max(0, x))
    return t * t * (3 - 2 * t)
  }
  let focal = 4,
    aperture = 1.65
  w.film.render = (scene, lens, _, __, ...lights) => {
    if (!window.scout || window.expose) pass(scene, lens, focal, aperture, ...lights)
  }
  w.camera = (sim, dt, jump, body) => {
    camera(sim, dt, jump, body)
    const t = window.stamp
    const lens = w.cam
    const p = body.pos
    const look = (angle, d, height, tilt, fov, lead = 0, offset = 0) => {
      lens.fov = fov
      focal = d
      lens.updateProjectionMatrix()
      lens.position.set(p.x + d * Math.sin(angle), p.y + height + tilt, p.z - d * Math.cos(angle))
      lens.lookAt(p.x + offset, p.y + height, p.z + lead)
      lens.updateMatrixWorld()
    }
    if (t < 3.14) {
      const pan = ease(t / 3.38)
      aperture = 6.3
      look(
        0.55 - 0.3 * pan,
        1.295 + 0.4 * pan,
        1.571 - 0.068 * pan,
        0.033 + 0.026 * pan,
        21.1 + 0.9 * pan,
        0,
        0.004
      )
      return
    }
    if (t < 11.38) {
      const reveal = ease((t - 3.57) / 3.37)
      const accelerate = ease((t - 6.95) / 1.23)
      const turn = ease((t - 8.32) / 2.55)
      const sweep = ease((t - 9.51) / 0.59)
      aperture = 1.37 + 1.63 * reveal
      look(
        2.96 - 1.53 * reveal + 0.38 * turn,
        4.43 - 1.24 * reveal + 0.22 * accelerate,
        0.952 + 0.11 * (1 - reveal),
        1.15 - 0.92 * reveal - 0.091 * turn,
        43 - 3 * reveal,
        -0.114 + sweep * 0.22,
        0.196 * (1 - reveal)
      )
      return
    }
    if (t < 15.03) {
      const truck = ease((t - 11.45) / 3.55)
      aperture = 1.42
      look(
        -0.22 - 1.52 * truck,
        3.8 - 0.37 * truck,
        0.951,
        0.26 + 0.316 * truck,
        39.1,
        0,
        0.107 - 0.15 * truck
      )
      return
    }
    const back = ease((t - 15.02) / 3.35)
    const push = ease((t - 18.08) / 3.39)
    aperture = 1.6 + 5.7 * push
    look(
      4.49 - 0.955 * back + 0.18 * push,
      3.55 - 2.294 * push,
      0.957 + 0.615 * push,
      0.225 - 0.186 * push,
      38.3 - 17.6 * push,
      0,
      0.009
    )
  }
  w.pitch = 0.19
  w.radius = 3.86
  g.pos.set(0, 0, -0.45)
  g.camYaw = 0
  pressed.clear()
}
const walkingFrame = (i) => {
  const { g, w, sound, pressed, simulate } = probe()
  const t = (window.stamp = i / 60)
  if (i === 204) pressed.add('KeyW')
  if (i === 451) pressed.add('ShiftLeft')
  if (i === 569) {
    pressed.delete('KeyW')
    pressed.add('KeyS')
  }
  if (i === 654) pressed.delete('ShiftLeft')
  if (i === 705) {
    pressed.delete('KeyS')
    pressed.add('KeyD')
  }
  if (i === 746) {
    pressed.delete('KeyD')
    pressed.add('KeyW')
  }
  if (i === 779) pressed.add('ShiftLeft')
  if (i === 848) pressed.clear()
  if (i === 927) pressed.add('KeyS')
  if (i === 1075) pressed.clear()
  w.between.capture(g)
  simulate(1 / 60)
  window.expose = !window.scout || i % 15 === 0 || (i >= 564 && i <= 609 && i % 3 === 0)
  w.draw(g, 1 / 60)
  sound.update(g.fighting, false, false, g.speed, false, false, w.hero.stepCount)
  if (g.scene || g.fighting) throw Error('途中受到场景事件打断 ' + i)
  if (window.expose) {
    if (window.scout)
      window.walkChecks.push(
        [i, t, g.pos.x, -g.pos.z, g.speed, g.yaw, w.hero.stepCount].map((n) => +n.toFixed(3))
      )
    return w.gl.domElement.toDataURL('image/jpeg', 0.973).split(',')[1]
  }
}
async function scout() {
  const dir = path.resolve('../walk-scout')
  fs.mkdirSync(dir, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 864, height: 486 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 430))
    })
    await page.goto(pathToFileURL('../trial.html').href)
    await page.locator('[data-do=start]').click()
    await page.locator('[data-do=normal]').click()
    await page.waitForFunction(() => probe().playing, null, { timeout: 60000 })
    await page.evaluate(() => {
      const { w, drive } = probe()
      drive(true)
      window.scout = true
      w.setQuality('auto')
    })
    await page.evaluate(initAudio, walkLength)
    await page.evaluate(startWalking)
    for (let i = 0; i < walkLength * fps; i++) {
      const data = await page.evaluate(walkingFrame, i)
      if (data) fs.writeFileSync(dir + '/frame' + i + '.jpg', Buffer.from(data, 'base64'))
      if (errors.length) throw Error(errors.join('\n'))
    }
    const checks = await page.evaluate(() => window.walkChecks)
    fs.writeFileSync(dir + '/walk.json', JSON.stringify(checks))
    console.table(checks.filter((row) => row[0] % 60 === 0))
    fs.writeFileSync(dir + '/walk.pcm', Buffer.from(await page.evaluate(() => exportMix()), 'base64'))
  } finally {
    await browser.close()
  }
}
async function produce(name, duration, begin, draw, width = 1600, height = 900, gallery = false) {
  const dir = path.resolve('../movies')
  fs.mkdirSync(dir, { recursive: true })
  const stem = path.join(dir, name),
    frames = Math.round(fps * duration)
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  const encoder = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-codec:v',
      'mjpeg',
      '-i',
      '-',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-threads',
      '6',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '16',
      '-color_range',
      'tv',
      '-colorspace',
      'bt709',
      '-color_trc',
      'bt709',
      '-color_primaries',
      'bt709',
      '-vf',
      'scale=out_color_matrix=bt709',
      stem + '-mute.mp4',
    ],
    { windowsHide: true, stdio: ['pipe', 'ignore', 'inherit'] }
  )
  const done = new Promise((r) => encoder.on('close', r))
  const errs = []
  try {
    const p = await b.newPage({ viewport: { width, height } })
    p.on('pageerror', (e) => errs.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errs.push(m.text().slice(-660))
    })
    await p.goto(pathToFileURL('../trial.html').href)
    if (gallery) {
      await p.locator('[data-do=gallery]').click()
      await p.waitForFunction(() => probe().page === 'gallery' && probe().gallery?.ready)
    } else {
      await p.locator('[data-do=start]').click()
      await p.locator('[data-do=normal]').click()
      await p.waitForFunction(() => probe().playing)
    }
    await p.evaluate(() => {
      const { drive, w } = probe()
      drive(true)
      w.setQuality('high')
    })
    await p.evaluate(initAudio, duration)
    await p.evaluate(begin)
    for (let i = 0; i < frames; i++) {
      const frame = Buffer.from(await p.evaluate(draw, i), 'base64')
      if (!encoder.stdin.write(frame)) await new Promise((resolve) => encoder.stdin.once('drain', resolve))
      if (i % 50 === 0) {
        console.log(name, i, frames)
        fs.writeFileSync(stem + i + '.jpg', frame)
      }
      if (errs.length) throw Error(errs.join(' '))
    }
    encoder.stdin.end()
    fs.writeFileSync(stem + '.pcm', Buffer.from(await p.evaluate(() => exportMix()), 'base64'))
    const code = await done
    if (code !== 0) throw Error('视频编码失败')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      stem + '-mute.mp4',
      '-f',
      's16le',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-i',
      stem + '.pcm',
      '-af',
      'afade=type=out:start_time=' + (duration - 0.5) + ':duration=0.5',
      '-c:a',
      'aac',
      '-b:a',
      '224k',
      '-c:v',
      'copy',
      '-movflags',
      '+faststart',
      stem + '.mp4',
    ])
    console.log('OK', name, fs.statSync(stem + '.mp4').size)
  } finally {
    encoder.stdin.end()
    await b.close()
  }
}
if (require.main === module) {
  if (process.argv.includes('--scout')) scout()
  else produce('gait', walkLength, startWalking, walkingFrame, 1920, 1080)
}
module.exports = { produce }
