// 观物阁中真实的剑客与待机动作，镜头只改变玩家能拖动的三个参数。
const { produce } = require('./capture.cjs')
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')

const duration = 16
const begin = () => {
  const { gallery: a, w } = probe()
  a.switch('sword')
  a.closeup()
  const draw = w.film.render.bind(w.film)
  w.film.render = (...args) => {
    if (!window.scout || window.expose) draw(...args)
  }
  window.sweep = (t, start, stop) => {
    const u = Math.max(0, Math.min(1, (t - start) / (stop - start)))
    return u * u * (3 - 2 * u)
  }
}

const portrait = (i) => {
  const { gallery: a, w, sound } = probe()
  const t = (window.stamp = i / 60)
  const ease = window.sweep
  // 红绸与发结入画，移向眼睛，再沿另一侧看眼神回转。最后一个镜头略退回。
  if (t < 10.25) {
    const first = ease(t, -1.84, 5.1),
      second = ease(t, 3.32, 10.94)
    const push = ease(t, -0.6, 6.65),
      slide = ease(t, 6.8, 10.92)
    a.turn = 1.22 - 0.77 * first - 1.085 * second
    a.dist = 1.814 - 1.011 * push + 0.326 * slide
    a.focus = 1.531 + 0.065 * push - 0.021 * slide
    a.lift = 0.14 - 0.178 * first + 0.106 * second
  } else {
    const third = ease(t, 9.36, 15.95)
    a.turn = 0.817 - 0.259 * third
    a.dist = 0.898 + 0.476 * third
    a.focus = 1.592 - 0.032 * third
    a.lift = 0.013 - 0.068 * third
  }
  window.expose = !window.scout || i % 30 === 0 || [164, 416, 433, 614, 615, 746, 958].includes(i)
  a.draw(1 / 60)
  if (!window.scout) sound.gallery()
  if (window.expose) return w.gl.domElement.toDataURL('image/jpeg', 0.981).split(',')[1]
}

async function scout() {
  const dir = '../portrait-scout/'
  fs.mkdirSync(dir, { recursive: true })
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const p = await b.newPage({ viewport: { width: 1360, height: 765 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.goto(pathToFileURL('../trial.html').href)
    await p.locator('[data-do=gallery]').click()
    await p.waitForFunction(() => probe().page === 'gallery' && probe().gallery?.ready)
    await p.evaluate(() => {
      window.scout = true
      const { drive, w } = probe()
      drive(true)
      w.setQuality('high')
    })
    await p.evaluate(begin)
    for (let i = 0; i < duration * 60; i++) {
      const data = await p.evaluate(portrait, i)
      if (data) fs.writeFileSync(dir + 'sample' + i + '.jpg', Buffer.from(data, 'base64'))
      if (errors.length) throw Error(errors.join('\n').slice(-600))
    }
    console.log('PASS', duration * 60, 'frames')
  } finally {
    await b.close()
  }
}

if (process.argv.includes('--scout')) scout()
else produce('portrait', duration, begin, portrait, 1920, 1080, true)
