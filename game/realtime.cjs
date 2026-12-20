// 在正常时钟下通过浏览器键盘走完全章。测试接口只读，键位走真实的 keydown/keyup 路径。
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const shot = '../realtime/'
fs.mkdirSync(shot, { recursive: true })
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  const p = await b.newPage({ viewport: { width: 1440, height: 810 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(-360))
  })
  const start = Date.now()
  const log = (...args) => console.log(Math.round((Date.now() - start) * 0.001), ...args)
  const wait = (ms) => p.waitForTimeout(ms)
  const held = new Set()
  const apply = async (keys = []) => {
    for (const k of held)
      if (!keys.includes(k)) {
        await p.keyboard.up(k)
        held.delete(k)
      }
    for (const k of keys)
      if (!held.has(k)) {
        await p.keyboard.down(k)
        held.add(k)
      }
  }
  const key = async (code) => {
    await p.keyboard.press(code)
  }
  const click = async (n) =>
    p
      .locator('[data-do="' + n + '"]:visible')
      .last()
      .click()
  const snap = (n) => p.screenshot({ path: shot + n + '.jpg', quality: 93 })
  const read = () =>
    p.evaluate(() => {
      const { g, w, page } = window.probe()
      const range = (o) => Math.hypot(o.x - g.pos.x, o.z - g.pos.z)
      const e = g.focus?.alive
        ? g.focus
        : g.enemies.filter((a) => a.alive).sort((a, b) => range(a.pos) - range(b.pos))[0]
      return {
        page,
        t: g.time,
        x: g.pos.x,
        d: g.d,
        yaw: g.camYaw,
        stage: g.s,
        phase: g.action,
        ready: g.standing,
        age: g.t,
        meds: g.meds,
        hp: g.health,
        energy: g.power,
        parry: g.parryWon,
        target: g.objective,
        interact: g.interact?.name,
        flags: g.f,
        dead: g.dead,
        complete: g.complete,
        story: g.scene?.id,
        storyTime: g.scene?.age,
        score: g.score,
        ring: g.trainingRing,
        distance: Math.min(
          100,
          ...g.rings.filter((r) => r.delay <= 0 && !r.passed).map((r) => range(r.center) - r.r)
        ),
        duel: !!g.battle,
        evade: g.dodgeCd,
        cut: w.moment.active,
        cart: g.pendingTravel,
        e: e && {
          x: e.pos.x,
          d: -e.pos.z,
          gap: range(e.pos) - e.radius,
          type: e.kind,
          armor: e.armor,
          state: e.state,
          time: e.timed,
          block: g.block(g.pos, e.pos),
          energy: e.life,
          locked: !!g.focus?.alive,
          special: g.special,
        },
      }
    })
  function direction(s, x, d, fast) {
    const c = Math.cos(s.yaw),
      sn = Math.sin(s.yaw)
    const dx = x - s.x,
      dz = s.d - d
    const dist = Math.max(1e-5, Math.hypot(dx, dz))
    const side = (dx * c - dz * sn) / dist,
      forward = -(dx * sn + dz * c) / dist
    const keys = []
    if (Math.abs(forward) > 0.391) keys.push(forward > 0 ? 'w' : 's')
    if (Math.abs(side) > 0.391) keys.push(side > 0 ? 'd' : 'a')
    if (fast && dist > 1.08) keys.push('Shift')
    return keys
  }
  let menu = '',
    clips = 0,
    seen = '',
    last = 0,
    guard = 0,
    uses = 0
  const captured = new Set()
  async function step(s) {
    if (s.complete) return false
    if (s.dead || s.page === 'death') throw Error('试玩战败 ' + s.target)
    if (s.page !== 'play') throw Error('游戏中断 ' + s.page)
    const stamp = Date.now()
    if (s.target !== menu) {
      menu = s.target
      log(menu, '进度', s.stage, s.score, '气血', s.hp)
    }
    if (s.story || s.cut) {
      await apply()
      const name = s.story || 'armor'
      if (!captured.has(name)) {
        captured.add(name)
        if (s.story) await wait(480)
        await snap('scene-' + name)
      }
      if (s.story && s.storyTime > 0.65) await key('e')
      await wait(68)
      return true
    }
    if (s.cart) {
      await apply(['w'])
      await wait(100)
      return true
    }
    if (s.ring) {
      await apply()
      if (s.distance < 1.17 && s.evade <= 0) {
        await apply(['d'])
        await wait(29)
        await key('Space')
        await wait(35)
        await apply()
      }
      return true
    }
    if (!s.e) return false
    const e = s.e
    if (e.type !== seen) {
      seen = e.type
      log('迎战', e.type)
      if (!captured.has(e.type)) {
        await snap('duel-' + e.type)
        captured.add(e.type)
      }
    }
    if (!e.locked && e.gap < 16 && stamp - guard > 380) {
      await key('l')
      guard = stamp
    }
    const limit = e.type === 'boss' && e.state === 'stagger' ? 1.75 : 1.37
    if (e.gap > limit || e.block) {
      await apply(direction(s, e.x + (e.block && e.gap < 8 ? 5 : 0), e.d, false))
    } else await apply()
    if (stamp - last < 90) return true
    let attack = ''
    if (e.special && e.gap < 2.22) attack = 'j'
    else if (s.distance < 1.57 && s.evade <= 0) attack = 'Space'
    else if (s.hp < 64 && s.meds && s.ready) attack = 'q'
    else if (e.state === 'crush' && e.time > 0.5 && e.time < 0.645 && s.evade <= 0) attack = 'Space'
    else if (['pounce', 'sweep'].includes(e.state) && e.time > 0.55 && e.time < 0.65 && s.ready) attack = 'f'
    else if (e.gap <= limit && !e.block) {
      if (s.energy === 3 && s.flags.smith && s.ready) attack = 'r'
      else if (s.ready || (s.age > 0.77 && s.phase !== 'charge')) attack = e.armor || s.parry > 0 ? 'k' : 'j'
    }
    if (attack) {
      await key(attack)
      last = stamp
      clips++
    }
    return true
  }
  async function go(x, d, r = 0.52) {
    const limit = Date.now() + 130000
    let x0 = 999,
      d0 = 999,
      moved = Date.now()
    while (Date.now() < limit) {
      const s = await read()
      if (s.complete) return
      if (await step(s)) moved = Date.now()
      else {
        const dist = Math.hypot(s.x - x, s.d - d)
        if (dist <= r && !s.duel) {
          await apply()
          return
        }
        if (Math.hypot(s.x - x0, s.d - d0) > 0.14) {
          x0 = s.x
          d0 = s.d
          moved = Date.now()
        }
        if (Date.now() - moved > 5500) throw Error('路点不可达 ' + JSON.stringify([x, d, s]))
        if (dist > r) await apply(direction(s, x, d, true))
        else await apply()
      }
      await wait(27)
    }
    throw Error('路点超时 ' + JSON.stringify([x, d, await read()]))
  }
  async function use() {
    await apply()
    await wait(620)
    const limit = Date.now() + 6600
    while (Date.now() < limit) {
      const s = await read()
      if (s.complete) return
      if (s.interact && s.ready) {
        log('互动', s.interact)
        await key('e')
        uses++
        await wait(175)
        break
      }
      await step(s)
      await wait(55)
    }
    if (Date.now() >= limit) throw Error('无法互动 ' + JSON.stringify(await read()))
    for (let n = 0; n < 350; n++) {
      const s = await read()
      if (s.complete || (!s.story && !s.cut && !s.ring)) return
      await step(s)
      await wait(22)
    }
    throw Error('演出未结束')
  }
  async function visit(route) {
    for (const item of route) {
      if (item === 'use') await use()
      else if (typeof item === 'number') await wait(item)
      else await go(...item)
    }
  }
  try {
    await p.goto(pathToFileURL('../trial.html').href)
    await click('start')
    await click('normal')
    await p.waitForFunction(() => window.probe().playing, null, { timeout: 45000 })
    log('入城', b.version())
    await visit([
      [-0.68, 7.25],
      'use',
      [0, 64],
      [11, 72],
      [14, 91],
      'use',
      [11, 115],
      [10, 136],
      [6, 135],
      'use',
      [11, 153],
      [-11, 154],
      [-11, 109],
      [-12.48, 113.1],
      'use',
    ])
    for (let n = 0; n < 3 && !(await read()).flags.bell; n++)
      await visit([[-11, 109], [-12.48, 113.1], 'use'])
    await visit([
      [-11, 152],
      [-9.16, 159.93],
      'use',
      'use',
      [9.16, 159.93],
      'use',
      'use',
      'use',
      2000,
      [0, 165],
      [0, 194],
      [0, 217],
      [1.78, 236.45],
      'use',
      [2.1, 238],
      [-23, 235],
      [-23.4, 233.73],
      'use',
      [-23, 234],
      [2.15, 235.68],
      [2.55, 240],
      [2.42, 242],
      [0, 250],
      [4, 254],
      [4, 265],
      [-4, 273],
      [-4, 283],
      [3, 290],
      'use',
      [0, 309],
      [-3.54, 308],
      'use',
      [-3.7, 67.91],
      'use',
      [3.15, 312.61],
      'use',
      [0, 334],
      1800,
      [0.13, 347.31],
      'use',
      740,
      [-3.7, 386],
      [-4.62, 388.71],
      'use',
      3000,
      [0, 387],
      'use',
      700,
      [11, 79],
      [11, 72],
      [0, 65],
      [0, 8],
      'use',
      1100,
    ])
    await snap('end')
    const end = await read()
    assert(end.complete)
    assert.equal(end.stage, 8)
    assert.equal(end.score, 3)
    assert(!errors.length, errors.join(' '))
    log(
      'LIVE PASS',
      JSON.stringify({ uses, clips, stage: end.stage, side: end.score, seconds: Math.round(end.t) })
    )
  } catch (e) {
    await snap('interrupted').catch(() => {})
    console.error(await read().catch(() => null))
    throw e
  } finally {
    await apply().catch(() => {})
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
