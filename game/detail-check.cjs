// 从观物阁同一份绑定骨架采集多面观，保留实机着色、光照和后期。
const { chromium } = require('playwright')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const dir = '../portraits/' + (process.argv[2] || 'check') + '/'
const angles = [
  ['key', 0.588, 0.862, 0.016, 1.558, 0.006],
  ['prime', 0.54, 1.39, -0.066, 1.564, 0.012],
  ['alt', 0.59, 1.52, -0.035, 1.55, 0],
  ['front', 0, 0.606, 0.003, 1.604, -0.014],
  ['side', 1.55, 0.81, 0.01, 1.59, 0.04],
  ['back', 2.665, 1.618, 0.187, 1.403, 0.13],
  ['left', -0.72, 0.715, 0.15, 1.594, -0.025],
  ['close', 0.672, 0.553, 0.019, 1.581, -0.046],
  ['crown', 1.079, 0.922, 0.72, 1.67, 0.06],
  ['low', -1.144, 0.696, -0.29, 1.576, 0],
  ['half', 0.314, 0.554, 0.08, 1.577, -0.05, 2.688],
  ['shut', 0.314, 0.554, 0.08, 1.577, -0.05, 2.738],
  ['long', 0.607, 1.45, 0.012, 1.413, 0.024],
  ['running', 1.95, 1.86, 0.04, 1.332, 0.12, 1.84, 5.28],
]
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  fs.mkdirSync(dir, { recursive: true })
  let errors = []
  try {
    const p = await browser.newPage({ viewport: { width: 1160, height: 1088 } })
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.goto(pathToFileURL('../trial.html').href)
    await p.locator('[data-do=gallery]').click()
    await p.waitForFunction(() => window.probe()?.page === 'gallery' && window.probe().gallery?.ready)
    await p.evaluate(() => {
      const { drive, w, gallery: a } = probe()
      drive(true)
      w.setQuality('high')
      a.switch('sword')
      a.closeup()
      a.draw(1 / 60)
    })
    for (const shot of angles) {
      if (process.argv[3] && !process.argv.slice(3).includes(shot[0])) continue
      const raw = await p.evaluate(([name, yaw, dist, pitch, focus, z, t = 0.79, speed = 0]) => {
        const { w, gallery: a } = probe()
        const h = a.hero,
          c = a.cam
        if (speed) {
          a.pose = 'run'
          for (let j = 0; j < 100; j++)
            h.update({
              calm: true,
              sheathed: true,
              snapSheath: true,
              dt: 1 / 60,
              time: t - (99 - j) / 60,
              speed,
              moveZ: -1,
              action: 'run',
              t: 0,
              bell: true,
              power: 3,
              tassel: true,
            })
        } else {
          a.t = t - 1 / 60
          a.draw(1 / 60)
        }
        h.root.updateMatrixWorld(true)
        const center = c.position.clone().set(0, focus, z)
        c.position
          .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
          .multiplyScalar(dist)
          .add(center)
        c.fov = name === 'prime' ? 18 : name === 'alt' ? 19 : 33
        c.lookAt(center)
        c.updateProjectionMatrix()
        w.film.render(a.scene, c, dist + 0.25, 0, 0, true, 0.35)
        return w.gl.domElement.toDataURL('image/png').split(',')[1]
      }, shot)
      fs.writeFileSync(dir + shot[0] + '.png', Buffer.from(raw, 'base64'))
    }
    if (errors.length) throw Error(errors.join('\n'))
    console.log('Head views saved', dir)
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
