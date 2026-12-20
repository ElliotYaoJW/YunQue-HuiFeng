// 通过用户实际会按的按键和界面操作测试。仅用调试接口读取结果。
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.stack))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(-480))
    })
    const click = (n) =>
      p
        .locator('[data-do="' + n + '"]:visible')
        .last()
        .click({ timeout: 8000 })
    const wait = (ms) => p.waitForTimeout(ms),
      press = (k) => p.keyboard.press(k)
    const scene = (n) => p.waitForFunction((n) => window.probe().page === n, n, { timeout: 40000 })
    const snap = (n) => p.screenshot({ path: '../input-' + n + '.jpg', quality: 94 })
    const state = () =>
      p.evaluate(() => {
        const { g, w, sound, page, lib, opts } = window.probe()
        return {
          page,
          mode: g.saved.mode,
          alive: g.enemies.filter((e) => e.alive).length,
          hp: g.health,
          meds: g.meds,
          phase: g.boss?.phase,
          focus: g.focus?.kind,
          stage: g.s,
          d: g.d,
          save: lib.get('main')?.stage,
          board: !!g.f.board,
          keys: opts.keys,
          geo: w.gl.info.memory.geometries,
          tex: w.gl.info.memory.textures,
          programs: w.gl.info.programs?.length,
          lock: !!document.pointerLockElement,
          clips: Object.keys(sound.clips).sort(),
          quality: w.quality,
          webgl: w.gl.getContext().getError(),
        }
      })
    const ready = async () => {
      await scene('play')
      await wait(152)
    }
    await p.goto(pathToFileURL('../trial.html').href)
    await scene('title')
    console.log('Chrome', b.version())
    await click('prefs')
    await p.locator('[data-opt=autoLock]').uncheck()
    await p.locator('[data-opt=master]').fill('16')
    await click('keys')
    await p.locator('[data-bind=use]').click()
    await press('b')
    await click('prefs')
    await click('back')
    await click('start')
    await click('normal')
    await ready()
    console.log('start', await state())
    assert.equal((await state()).keys.use, 'KeyB')
    // 验证游戏与录制器能依次解码同一套离线音源。各自占用独立的音频上下文。
    const decoded = await p.evaluate(async () => {
      const { sound } = window.probe()
      const repeat = new sound.constructor()
      try {
        await repeat.unlock()
        return Object.keys(repeat.clips).sort()
      } finally {
        await repeat.ctx?.close()
      }
    })
    assert.deepEqual(decoded, ['armor', 'break', 'light', 'miss', 'ult'])
    assert.deepEqual((await state()).clips, decoded)
    await p.keyboard.down('w')
    await p.waitForFunction(() => window.probe().g.d >= 7.09)
    await p.keyboard.up('w')
    await wait(100)
    await press('b')
    await p.waitForFunction(() => window.probe().g.scene?.age > 0.4)
    await press('b')
    await wait(120)
    assert((await state()).board)
    await press('p')
    await scene('pause')
    await click('journal')
    await wait(300)
    await snap('map')
    await click('back')
    await click('prefs')
    await p.selectOption('[data-opt=quality]', 'low')
    await click('back')
    await click('resume')
    await ready()
    assert.equal((await state()).quality, 'low')
    await p.reload()
    await scene('title')
    await click('continue')
    await ready()
    const saved = await state()
    assert(saved.board && saved.d === 9 && saved.quality === 'low' && saved.keys.use === 'KeyB')
    await p.keyboard.down('w')
    await p.waitForFunction(() => window.probe().g.d > 16.46)
    await p.keyboard.up('w')
    await wait(100)
    assert(!(await state()).focus)
    await p.mouse.click(670, 502, { button: 'middle' })
    await wait(120)
    assert.equal((await state()).focus, 'lantern')
    for (let i = 0; i < 22 && (await state()).alive; i++) {
      await p.mouse.click(673, 510)
      await wait(185)
    }
    await wait(350)
    await snap('fight')
    console.log('after bridge', await state())
    assert.equal((await state()).stage, 1)
    await press('p')
    await click('exit')
    await click('home')
    await click('duel')
    await click('normal')
    await ready()
    assert(!(await state()).focus)
    await press('l')
    await press('c')
    await wait(130)
    assert.equal((await state()).focus, 'boss')
    await p.mouse.down({ button: 'right' })
    await wait(550)
    await p.mouse.up({ button: 'right' })
    await wait(270)
    assert(await p.evaluate(() => window.probe().g.charged))
    const stats = []
    for (let i = 0; i < 10; i++) {
      await press('p')
      await scene('pause')
      if (i === 2 || i === 7) {
        await click('prefs')
        await p.selectOption('[data-opt=quality]', i === 2 ? 'high' : 'auto')
        await click('back')
      }
      await click('retry')
      await ready()
      await wait(180)
      const r = await state()
      stats.push([r.geo, r.tex, r.programs])
      assert(r.alive === 1 && r.phase === 1 && r.hp === 100 && r.meds === 3 && r.save === 1 && r.webgl === 0)
      assert.deepEqual(r.clips, ['armor', 'break', 'light', 'miss', 'ult'])
    }
    console.log('retries', stats)
    await p.evaluate(() => window.dispatchEvent(new Event('blur')))
    await scene('pause')
    await click('resume')
    await p.waitForFunction(() => window.probe().g.dead, null, { timeout: 58000 })
    await scene('death')
    await snap('death')
    await click('easier')
    await ready()
    const again = await state()
    assert.equal(again.mode, 'story')
    assert.equal(again.hp, 100)
    assert.equal(again.save, 1)
    await press('p')
    await click('exit')
    await click('home')
    await click('continue')
    await ready()
    assert.equal((await state()).stage, 1)
    console.log('return to main', await state())
    assert(!errors.length, errors.join(';'))
    console.log('INPUT PASS')
  } finally {
    await b.close()
  }
})()
