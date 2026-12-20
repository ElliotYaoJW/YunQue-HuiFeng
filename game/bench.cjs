// 基准测试只使用本机 Chrome 的 requestAnimationFrame，不用视频导出的离线时间步计算帧率。
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const labels = process.argv.slice(2)
const jobs = labels.length
  ? labels
  : ['bridge:auto', 'crowd:auto', 'boss:auto', 'ult:auto', 'wrist:auto', 'boss:low', 'boss:high']
const frames = Number(process.env.FRAMES || 210)
;(async () => {
  const client = await chromium.launch({ channel: process.env.APP_BROWSER || 'chrome', headless: true })
  try {
    const p = await client.newPage({ viewport: { width: 1920, height: 1080 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text().slice(0, 240))
    })
    await p.goto(pathToFileURL('../trial.html').href)
    const t = Date.now()
    await p.locator('[data-do=start]').click()
    await p.locator('[data-do=normal]').click()
    await p.waitForFunction(() => probe().playing, null, { timeout: 90000 })
    const meta = { chrome: client.version(), start: Date.now() - t, frames }
    Object.assign(
      meta,
      await p.evaluate(() => {
        const { w, drive, g } = probe()
        drive(true)
        window.saved = structuredClone(g.saved)
        w.gl.info.autoReset = false
        const gx = w.gl.getContext(),
          dbg = gx.getExtension('WEBGL_debug_renderer_info')
        return { gpu: dbg ? gx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown', ratio: devicePixelRatio }
      })
    )
    console.log(meta)
    const runs = []
    for (const id of jobs) {
      const obj = await p.evaluate(
        async ({ id, frames }) => {
          const [scene, quality] = id.split(':')
          const { w, gameFrom, pressed, simulate, sound, hud } = probe()
          w.moment.stop()
          w.setQuality(quality)
          pressed.clear()
          const crowd = scene === 'crowd',
            begin = scene === 'bridge' || scene === 'slope',
            wrist = scene === 'wrist',
            ult = scene === 'ult'
          const at =
            scene === 'slope'
              ? { stage: 3, x: -12, d: 112, flags: { west1: true, west2: true } }
              : crowd
                ? { stage: 5, x: 0, d: 247, flags: { smith: true } }
                : window.saved
          gameFrom({ ...window.saved, ...at }, !begin && !crowd)
          const { g } = probe()
          const b = g.boss
          if (begin) pressed.add('KeyW')
          if (b) {
            b.armor = b.amax = 150000
            b.life = b.max = 150000
            g.pos.z = -342.4
            g.focus = b
          }
          g.health = 100
          w.draw(g, 1 / 60)
          const intervals = [],
            submit = [],
            calls = [],
            tris = []
          let prev = 0,
            acc = 0
          const next = () => new Promise((f) => requestAnimationFrame(f))
          for (let i = -65; i < frames; i++) {
            const tick = await next()
            const elapsed = prev ? tick - prev : 16.67
            prev = tick
            const dt = Math.max(0.0001, Math.min(elapsed * 0.001, 0.095))
            const start = performance.now()
            g.health = 100
            if (crowd)
              for (const e of g.enemies) {
                e.life = e.max = 20000
              }
            if (wrist && !w.moment.active) w.moment.start(1)
            if (ult && g.standing) {
              g.power = 3
              g.input('ult')
            }
            if (crowd && i % 19 === 0) g.input('left')
            if (begin && g.d > 19 && scene === 'bridge') g.pos.z = -1
            if (!begin && !wrist && !ult && !crowd) {
              if (i % 29 === 0) g.input('left')
              if (g.target && g.target.pos.distanceTo(g.pos) > 4.8) pressed.add('KeyW')
              else pressed.delete('KeyW')
            }
            w.gl.info.reset()
            acc += dt
            while (acc >= 1 / 60) {
              simulate(1 / 60)
              acc -= 1 / 60
            }
            w.draw(g, dt)
            hud.draw(g, w, dt)
            document.querySelector('#game').style.opacity = w.moment.active ? '0' : '1'
            sound.update(g.fighting, !!g.boss, g.restored, g.speed, false, false, w.hero.stepCount)
            if (i >= 0) {
              intervals.push(elapsed)
              submit.push(performance.now() - start)
              calls.push(w.gl.info.render.calls)
              tris.push(w.gl.info.render.triangles)
            }
          }
          const pct = (list, p = 0.95) =>
            +list
              .slice()
              .sort((a, b) => a - b)
              [Math.floor((list.length - 1) * p)].toFixed(2)
          const fps = (1000 * intervals.length) / intervals.reduce((a, b) => a + b, 0)
          const buf = w.gl.domElement
          return {
            id,
            w: buf.width,
            h: buf.height,
            rate: +fps.toFixed(2),
            ms50: pct(intervals, 0.5),
            ms95: pct(intervals),
            over20: intervals.filter((n) => n > 20).length,
            cpu50: pct(submit, 0.5),
            cpu95: pct(submit),
            calls95: pct(calls),
            tris95: pct(tris),
            webgl: w.gl.getContext().getError(),
          }
        },
        { id, frames }
      )
      runs.push(obj)
      console.log(JSON.stringify(obj))
      fs.writeFileSync(
        '../' + (process.env.RESULT || 'bench') + '.json',
        JSON.stringify({ meta, runs, errors }, null, 2)
      )
    }
    if (errors.length) throw Error(errors.join('\n'))
  } finally {
    await client.close()
  }
})()
