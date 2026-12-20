// 以正式离线包在常用浏览器窗口尺寸里检查菜单和战斗界面。
const { chromium } = require('playwright')
const { pathToFileURL } = require('node:url')
const fs = require('node:fs')
const path = require('node:path')
const sizes = [
  [640, 300],
  [800, 450],
  [934, 568],
  [1024, 768],
  [1280, 720],
  [1920, 1080],
  [2560, 1080],
]
;(async () => {
  const dir = path.resolve('../layout')
  fs.mkdirSync(dir, { recursive: true })
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const p = await b.newPage()
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const snap = (n) => p.screenshot({ path: path.join(dir, n + '.jpg'), quality: 93 })
    await p.goto(pathToFileURL(process.argv[2] || '云阙回锋-空楼闻钟.html').href)
    await p.waitForSelector('#entry:not([inert])')
    const click = (n) =>
      p
        .locator('[data-do="' + n + '"]:visible')
        .last()
        .click()
    const check = async (tag, selector) => {
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height })
        await p.waitForTimeout(100)
        const violations = await p.evaluate((selector) => {
          const boxes = Array.from(document.querySelectorAll(selector))
            .map((e) => [e.id || e.getAttribute('data-do') || e.className, e.getBoundingClientRect()])
            .filter(([, r]) => r.width > 0 && r.height > 0)
          const overlaps = []
          for (let i = 0; i < boxes.length; i++) {
            const [a, r] = boxes[i]
            if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
              overlaps.push('clip ' + a)
            for (const [b, k] of boxes.slice(i + 1)) {
              if (
                Math.min(r.right, k.right) - Math.max(r.left, k.left) > 1 &&
                Math.min(r.bottom, k.bottom) - Math.max(r.top, k.top) > 1
              )
                overlaps.push(a + ' × ' + b)
            }
          }
          return overlaps
        }, selector)
        if (violations.length) {
          console.log(tag, width, height, violations.join(' / '))
          errors.push(tag + ' ' + width)
        }
        if (width === 640 || width === 934 || width === 1280 || violations.length) await snap(tag + width)
      }
    }
    const menu = '.headline,.bottom'
    await check('entry', menu)
    await p.evaluate(() => {
      document.querySelector('[data-do=continue]').hidden = false
      document.querySelector('#saveLabel').textContent = '人间烟火'
      document.querySelector('[data-do=epilogue]').hidden = false
    })
    await check('saved', menu)
    await p.setViewportSize({ width: 1280, height: 720 })
    await click('gallery')
    await p.waitForSelector('#who', { timeout: 60000 })
    await click('close')
    await check('portrait', '.caption,#viewhelp,.gallerytools button,.gallerytabs button')
    await click('sideways')
    await p.waitForTimeout(600)
    await click('still')
    await check('walk', '.caption,#viewhelp,.gallerytools button,.gallerytabs button')
    await click('turnaround')
    await p.waitForTimeout(280)
    await click('still')
    await check('shuttle', '.caption,#viewhelp,.gallerytools button,.gallerytabs button')
    await click('scene')
    await p.waitForSelector('#take', { timeout: 60000 })
    await check('take', '#take button,#scrub,#takeTime,.caption,#viewhelp')
    await click('home')
    await click('duel')
    await click('normal')
    await p.waitForSelector('#game', { timeout: 60000 })
    await check('duel', '.stats,#boss,#quest,#keys,#utilities,#talk')
    if (errors.length) throw Error(errors.join(','))
    console.log('LAYOUT PASS')
  } finally {
    await b.close()
  }
})()
