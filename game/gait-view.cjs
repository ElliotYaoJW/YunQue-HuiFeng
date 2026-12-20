const { chromium } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path')
const { pathToFileURL } = require('node:url')
const { execFileSync } = require('node:child_process')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const dir = '../motion/'
    fs.mkdirSync(dir, { recursive: true })
    const p = await b.newPage({ viewport: { width: 800, height: 720 } })
    p.on('pageerror', (e) => console.log('ERR', e.message))
    await p.goto(pathToFileURL('../trial.html').href)
    await p.locator('[data-do=gallery]').click()
    await p.waitForFunction(() => window.probe()?.page === 'gallery')
    await p.evaluate(() => {
      const { drive, w, gallery: a } = probe()
      drive(true)
      w.setQuality('high')
      a.turn = 1.55
      a.lift = 0.048
      a.focus = 0.934
      a.dist = 3.88
    })
    for (const [name, speed, yaw] of [
      ['relaxed', 1.62, 1.53],
      ['relaxBack', 1.62, 3.14],
      ['relaxFast', 5.28, 1.56],
      ['relaxFront', 1.62, 0.035],
      ['side', 1.62, 1.56],
      ['behind', 1.62, 3.14],
      ['run', 5.28, 1.54],
      ['front', 4.12, 0.39],
      ['back', 2.91, 1.28],
      ['lateral', 3.4, 3.14],
    ]) {
      const frames = await p.evaluate(
        ({ name, speed, yaw }) => {
          const { w, gallery: a } = probe()
          a.pose = 'walk'
          a.turn = yaw
          const frames = [],
            dt = 1 / 60,
            hero = a.hero,
            model = hero.update
          const cadence =
            speed < 2 ? 0.59 + 0.313 * speed : 1.16 + 0.101 * speed + Number(name === 'lateral') * 0.13
          const n = Math.round(60 / cadence)
          a.hero.update = (s) =>
            model({
              ...s,
              speed,
              sheathed: name.startsWith('relax'),
              moveX: name === 'lateral' ? 1 : 0,
              moveZ: name === 'back' ? 1 : name === 'lateral' ? 0 : -1,
            })
          for (let i = 0; i < 63; i++) a.hero.update({ action: 'run', dt, t: 0, time: i / 60 })
          for (let j = 0; j < n; j++) {
            if (Math.floor((j * 10) / n) !== Math.floor(((j - 1) * 10) / n)) {
              a.draw(dt)
              frames.push(w.gl.domElement.toDataURL('image/jpeg', 0.92).split(',')[1])
            } else {
              a.t += dt
              a.hero.update({ action: 'run', dt, t: 0, time: a.t })
            }
          }
          a.hero.update = model
          return frames
        },
        { name, speed, yaw }
      )
      for (const [i, data] of frames.entries())
        fs.writeFileSync(dir + name + i + '.jpg', Buffer.from(data, 'base64'))
      execFileSync('ffmpeg', [
        '-loglevel',
        'error',
        '-y',
        '-i',
        dir + name + '%d.jpg',
        '-vf',
        'scale=800:720,crop=530:720,scale=262:-2,tile=5x2',
        '-frames:v',
        '1',
        '-q:v',
        '2',
        dir + name + '.jpg',
      ])
      console.log(name, frames.length)
    }
  } finally {
    await b.close()
  }
})()
