// 首次进入场景与第一次释放招式时，另测相邻请求帧，捕捉着色器切换造成的明显停顿。
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const p = await b.newPage({ viewport: { width: 1920, height: 1080 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text().slice(-320))
    })
    await p.goto(pathToFileURL('../trial.html').href)
    await p.click('[data-do=start]')
    await p.click('[data-do=normal]')
    await p.waitForFunction(() => probe().playing, null, { timeout: 60000 })
    await p.evaluate(() => {
      probe().drive(true)
    })
    const all = []
    for (const part of ['road', 'lion', 'roofs', 'forge', 'duel', 'cut', 'hoist', 'home']) {
      const r = await p.evaluate(async (part) => {
        const { gameFrom, w, pressed, simulate, hud, sound } = probe()
        const fresh = probe().g.saved
        const states = {
          lion: { stage: 1, d: 26, flags: { board: true } },
          roofs: { stage: 3, d: 112, x: -11, flags: { board: true } },
          forge: { stage: 4, d: 218, x: 0, flags: { board: true } },
          duel: { stage: 6, d: 330, x: 0, flags: { board: true, smith: true } },
          hoist: {
            stage: 7,
            d: 386,
            x: 0,
            flags: { board: true, smith: true, bell: true, boat: true, shade: true, hoist: true },
          },
          home: {
            stage: 8,
            d: 24,
            x: 0,
            flags: { board: true, smith: true, bell: true, boat: true, shade: true },
          },
        }
        w.moment.stop()
        pressed.clear()
        if (states[part]) gameFrom({ ...fresh, ...states[part] }, part === 'duel')
        const { g } = probe()
        if (part === 'cut') {
          w.moment.start(1)
        }
        const timing = [],
          delays = [],
          compiles = []
        const gl = w.gl.getContext()
        const info = gl.getProgramInfoLog.bind(gl)
        const live = gl.getProgramInfoLog
        let index = 0
        gl.getProgramInfoLog = function (p) {
          const t = performance.now(),
            r = info(p)
          compiles.push([index, Math.round(performance.now() - t)])
          return r
        }
        const next = () => new Promise((r) => requestAnimationFrame(r))
        let last = await next()
        for (index = 0; index < 255; index++) {
          const now = await next()
          const gap = now - last
          last = now
          const begin = performance.now()
          if (index === 7) pressed.add('KeyW')
          if (index === 99) pressed.delete('KeyW')
          if (index === 19) g.input('dodge')
          if (index === 53 || index === 76 || index === 104) g.input('left')
          if (index === 162 && part === 'duel') {
            g.power = 3
            g.input('ult')
          }
          simulate(1 / 60)
          w.draw(g, 1 / 60)
          hud.draw(g, w, 1 / 60)
          sound.update(g.fighting, !!g.boss, g.restored, g.speed, false, false, w.hero.stepCount)
          const cpu = performance.now() - begin
          timing.push(gap)
          if (cpu > 22 || gap > 27) delays.push([index, +gap.toFixed(1), Math.round(cpu), g.action])
        }
        gl.getProgramInfoLog = live
        const data = {
          part,
          peak: Math.round(Math.max(...timing)),
          delays,
          compileCount: compiles.length,
          wait: compiles.reduce((s, c) => s + c[1], 0),
          compiles: compiles.filter((x) => x[1] >= 7),
          objects: g.enemies.map((e) => e.kind),
          programs: w.gl.info.programs.length,
        }
        return data
      }, part)
      all.push(r)
      console.log(JSON.stringify(r))
    }
    if (errors.length) throw Error(errors.join('\n'))
    fs.writeFileSync('../' + (process.env.RESULT || 'spikes') + '.json', JSON.stringify(all, null, 2))
  } finally {
    await b.close()
  }
})()
