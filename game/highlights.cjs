// 剪辑各段均由游戏实时模型和战斗判定驱动。换场时用章节检查点取景，不写发行页进度。
const { produce } = require('./capture.cjs')
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const begin = () => {
  const { g, w } = probe()
  const original = w.camera.bind(w)
  const state = (window.seq = {
    save: structuredClone(g.saved),
    offset: 0,
    scene: '',
    local: 0,
    events: [],
    shots: [],
  })
  const smooth = (x) => {
    x = Math.max(0, Math.min(1, x))
    return x * x * (3 - 2 * x)
  }
  const camera = w.cam
  w.camera = (a, dt, jump) => {
    original(a, dt, jump)
    const t = state.local / 60,
      p = a.pos
    const away = (angle, radius, above, y, fov, side = 0) => {
      camera.position.set(p.x + radius * Math.sin(angle), p.y + above, p.z - radius * Math.cos(angle))
      camera.lookAt(p.x + side, p.y + y, p.z)
      camera.fov = fov
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    }
    if (state.scene === 'mist') {
      const k = smooth((t + 0.18) / 3.4)
      const radius = 1.01 + 1.79 * k
      away(0.42 + 0.9 * k, radius, 1.626 - 0.396 * k, 1.57 - 0.579 * k, 37 + 8 * k, -0.067 - 0.25 * k)
    } else if (state.scene === 'gate') {
      away(3.34 - 0.16 * t, 3.95 + t * 0.44, 1.67 + 0.58 * t, 1.32 + 0.11 * t, 49, 0.37)
    } else if (state.scene === 'roof') {
      away(1.93 + 0.15 * t, 4.09, 1.41 + 0.33 * t, 1.19, 45, 0.16)
    } else if (state.scene === 'lion') {
      const pivot = a.enemies[0]?.pos?.clone() || p.clone()
      const loc = p.clone().lerp(pivot, 0.48)
      const r = 4.32 + 0.41 * Math.min(4.7, pivot.distanceTo(p))
      const angle = 1.02 + t * 0.156
      camera.position.set(
        loc.x + r * Math.cos(angle * 0.58),
        loc.y + 1.91 + 0.35 * Math.cos(t * 2.1),
        loc.z + r * Math.sin(angle * 0.58)
      )
      camera.lookAt(loc.x, loc.y + 1.025, loc.z)
      camera.fov = 43
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    }
  }
  window.swap = (i, scene, stage, x, d, flags = {}, trial = false) => {
    const { gameFrom, pressed } = probe()
    pressed.clear()
    w.moment.stop()
    gameFrom({ ...state.save, stage, x, d, flags }, trial)
    const a = probe().g,
      notify = a.emit
    a.emit = (e) => {
      if (
        ['tell', 'guard', 'contact', 'perfect', 'phase', 'pain', 'defeat', 'echo', 'ultimate'].includes(
          e.what
        )
      ) {
        state.events.push([
          Math.round(window.stamp * 60),
          scene,
          e.what,
          e.style || '',
          e.text || '',
          e.amount || '',
        ])
      }
      notify(e)
    }
    state.offset = i
    state.scene = scene
    w.radius = 5.1
  }
}
const playFrame = (i) => {
  const state = window.seq
  const { sound, simulate, w, pressed } = probe()
  window.stamp = i / 60
  const forward = () => pressed.add('KeyW')
  if (i === 0) window.swap(i, 'mist', 0, 0, 0.32)
  if (i === 188) {
    window.swap(i, 'gate', 0, 0, 7.1, { board: true })
    forward()
  }
  if (i === 300) {
    window.swap(i, 'lion', 1, 0.55, 33.6, { board: true })
    forward()
  }
  if (i === 558) {
    window.swap(i, 'roof', 2, -11.34, 93.9, { west1: true, chimes: true })
    forward()
    pressed.add('ShiftLeft')
  }
  if (i === 683) {
    window.swap(i, 'water', 3, 8, 163, { head1: true, bridge: true })
    probe().g.play('water')
  }
  if (i === 930) {
    window.swap(i, 'forge', 4, 1.5, 236.5, { apprentice: true, bridge: true })
    probe().g.input('use')
  }
  if (i === 1068) {
    window.swap(i, 'guardian', 6, 0, 326, { smith: true, tablet: true })
  }
  if (i === 1248) {
    window.swap(i, 'duel', 6, 0, 329, { smith: true, bell: true, shade: true }, true)
    forward()
    pressed.add('ShiftLeft')
  }
  const { g } = probe()
  const n = (state.local = i - state.offset)
  if (state.scene === 'mist' && n === 90) forward()
  if (state.scene === 'gate' && n === 25) pressed.add('ShiftLeft')
  if (state.scene === 'lion') {
    const a = g.enemies[0]
    if (a?.alive && !g.scene) {
      if (a.pos.distanceTo(g.pos) <= 4.31) pressed.delete('KeyW')
      if (a.state === 'pounce' && a.timed > 0.582 && a.timed < 0.637 && g.standing) {
        pressed.delete('KeyW')
        pressed.add('KeyA')
        state.evade = i + 1
      }
      if (state.evade === i) g.input('dodge')
      if (i === state.evade + 9) pressed.clear()
      if (g.counterTarget && g.action === 'dodge' && g.age > 0.247) g.input('left')
      else if (g.action === 'counter' && g.t > 0.71) g.input('left')
      else if (g.action === 'light2' && g.t > 0.73) g.input('left')
      else if (g.standing && g.saved.counters > 0) g.input('left')
    } else if (!a?.alive) pressed.clear()
  }
  if (state.scene === 'duel' && !w.moment.active) {
    const a = g.boss
    const close = a.pos.distanceTo(g.pos)
    if (close < 4.28) pressed.clear()
    if (g.standing && ['pounce', 'sweep'].includes(a.state) && a.timed > 0.577 && a.timed < 0.64)
      g.input('parry')
    else if (g.parryWon > 0 && g.action === 'parry' && g.freeze <= 0) {
      g.input('right')
      g.input('release')
    } else if (g.standing && g.saved.parries > 0 && g.power === 3) g.input('ult')
    else if (g.standing && close < 4.92 && n > 164) {
      g.input('right')
      g.input('release')
    } else if (g.standing && close > 5.56) forward()
  }
  simulate(1 / 60)
  const capture = !window.scout || i % 15 === 0
  if (!window.scout || i % 3 === 0 || w.moment.active || n === 0) {
    w.draw(g, window.scout && !w.moment.active ? 1 / 20 : 1 / 60)
  }
  sound.update(
    g.fighting,
    g.boss?.kind === 'boss',
    g.s === 7 ? 'escort' : g.restored,
    g.speed,
    g.scene?.id === 'home' || g.boss?.state === 'bow',
    g.zone === '听风廊',
    w.hero.stepCount,
    g.boss?.phase
  )
  if (capture) return w.gl.domElement.toDataURL('image/jpeg', 0.963).split(',')[1]
}
const total = 1740
async function scout() {
  const dir = '../montage'
  fs.mkdirSync(dir, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const p = await browser.newPage({ viewport: { width: 960, height: 540 } })
    p.on('pageerror', (e) => {
      throw Error(e.message)
    })
    p.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 560))
    })
    await p.goto(pathToFileURL('../trial.html').href)
    await p.locator('[data-do=start]').click()
    await p.locator('[data-do=normal]').click()
    await p.waitForFunction(() => probe().playing, null, { timeout: 60000 })
    await p.evaluate(() => {
      const { drive, w } = probe()
      drive(true)
      window.scout = true
      w.setQuality('auto')
    })
    await p.evaluate(begin)
    for (let i = 0; i < total; i++) {
      const data = await p.evaluate(playFrame, i)
      if (data) fs.writeFileSync(dir + '/' + i + '.jpg', Buffer.from(data, 'base64'))
    }
    console.log(await p.evaluate(() => JSON.stringify(seq.events)))
    for (let n = 0; n < total; n += 480) {
      execFileSync(
        'ffmpeg',
        [
          '-loglevel',
          'error',
          '-y',
          '-framerate',
          '1',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          '-i',
          '-',
          '-vf',
          'scale=254:144,tile=4x4',
          '-frames:v',
          '1',
          '-q:v',
          '2',
          dir + '/take' + n + '.jpg',
        ],
        {
          input: Buffer.concat(
            Array.from({ length: 16 }, (_, j) =>
              fs.readFileSync(dir + '/' + Math.min(total - 15, n + 30 * j) + '.jpg')
            )
          ),
        }
      )
    }
  } finally {
    await browser.close()
  }
}
if (require.main === module) {
  if (process.argv.includes('--scout')) scout()
  else produce('chapter', total / 60, begin, playFrame, 1920, 1080)
}
