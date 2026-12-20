const { chromium } = require('playwright'),
  { pathToFileURL } = require('url')
const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  { buildSync } = require('esbuild')
const route = buildSync({
  entryPoints: ['route.ts'],
  bundle: true,
  globalName: 'Flow',
  format: 'iife',
  write: false,
}).outputFiles[0].text
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const width = Number(process.env.SCREEN || 1360)
    const p = await b.newPage({ viewport: { width, height: Math.round((width * 9) / 16) } })
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(-550))
    })
    const click = (n) =>
      p
        .locator('[data-do="' + n + '"]:visible')
        .first()
        .click()
    await p.goto(pathToFileURL('../trial.html').href)
    await click('start')
    await click('normal')
    await p.waitForFunction(() => window.probe().playing, null, { timeout: 35000 })
    await p.addScriptTag({ content: route })
    const dir = '../tour'
    fs.mkdirSync(dir, { recursive: true })
    const step = Number(process.env.STEP || 31)
    await p.evaluate((alt) => {
      const { g, w, sound, drive } = window.probe()
      drive(true)
      window.proof = { clips: {}, state: 0, retry: 0, record: [], paused: false, fx: {}, k: 0, done: false }
      window.trip = Flow.route(g, 7, alt, false)
      const prev = g.emit
      g.emit = (e) => {
        prev(e)
        if (e.what === 'save') {
          const { lib } = window.probe()
          const saved = lib.get('main')
          if (g.saved.stage !== saved.stage || g.f.boat !== saved.flags.boat) throw Error('存档状态不一致')
          window.proof.record.push(saved.stage)
        }
        if (['cut', 'phase', 'story', 'battle', 'complete'].includes(e.what)) window.proof.fx[e.text || e.what] = 1
      }
      document.querySelector('#game').style.opacity = 1
      w.gl.info.autoReset = false
      w.setQuality('high')
    }, process.argv.includes('west'))
    let count = 0
    while (count++ < 240) {
      const info = await p.evaluate((step) => {
        const { g, w, hud, sound } = window.probe(),
          { proof, trip } = window
        let screenshot,
          final = false
        const snap = (name) => {
          if (!proof.clips[name]) {
            screenshot = name
            proof.clips[name] = 1
            return true
          }
        }
        for (let i = 0; i < 28 && !final; i++) {
          let dt = 0
          if (!w.moment.active) {
            for (let j = 0; j < step; j++) {
              const r = trip.next()
              dt += 1 / 60
              if (r.done) {
                final = true
                break
              }
              if (w.moment.active) break
            }
          } else dt = 0.075
          w.gl.info.reset()
          w.draw(g, Math.min(dt, 0.071))
          hud.draw(g, w, dt)
          document.querySelector('#game').style.opacity = w.moment.active ? '0' : '1'
          proof.k++
          proof.maxDraw = Math.max(proof.maxDraw || 0, w.gl.info.render.calls)
          proof.tris = Math.max(proof.tris || 0, w.gl.info.render.triangles)
          if (w.moment.active) {
            if (w.moment.time > 0.49 && snap('cut-' + w.moment.side)) break
          } else if (g.scene && g.scene.u > 0.54) {
            if (snap('reel-' + g.scene.id)) break
          } else if (g.s === 6 && g.boss) {
            const name = g.special
              ? 'last'
              : g.action === 'ult'
                ? 'ult-' + g.hitIndex
                : 'boss-' + g.boss.phase + '-' + g.boss.state
            if (snap(name)) break
          } else if (!g.scene) {
            const name = g.battle + (g.battle ? '' : '-' + g.zone + '-' + g.s)
            if (g.battleAge > 1 && snap(name)) break
            if (g.d > 72 && g.d < 77 && snap('fork')) break
            if (g.trainingRing && snap('bells')) break
            if (g.pendingTravel && snap('escort')) break
          }
          if (final) break
        }
        if (final) {
          proof.done = g.complete
          proof.saved = window.probe().lib.get('main').stage
          proof.score = g.score
          proof.memory = w.gl.info.memory
          proof.error = w.gl.getContext().getError()
        }
        return { screenshot, final, stage: g.s, time: Math.round(g.time), proof: final ? proof : null }
      }, step)
      if (info.screenshot) await p.screenshot({ path: dir + '/' + info.screenshot + '.jpg', quality: 87 })
      if (info.final) {
        console.log('finished', JSON.stringify(info.proof))
        assert(info.proof.done && info.proof.saved === 8 && info.proof.score === 3)
        break
      }
      if (count % 24 === 0) console.log('stage', info.stage, info.time)
      assert(!errors.length, errors.join(','))
    }
    assert(count < 240)
    await p.reload({ waitUntil: 'domcontentloaded' })
    await p.waitForFunction(() => window.probe()?.page === 'title')
    assert(await p.locator('[data-do=continue]').isVisible())
    assert(await p.locator('[data-do=epilogue]').isVisible())
    await click('epilogue')
    await p.waitForFunction(() => window.probe().playing, null, { timeout: 25000 })
    const result = await p.evaluate(() => ({
      scene: window.probe().g.s,
      side: window.probe().g.score,
      duel: window.probe().lib.get('duel').stage,
    }))
    console.log('reloaded', result, 'errors', errors)
    assert.deepEqual(result, { scene: 8, side: 3, duel: 6 })
    assert(!errors.length)
  } finally {
    await b.close()
  }
})()
