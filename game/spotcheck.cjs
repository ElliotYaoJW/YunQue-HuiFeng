// 美术定位。仅测试构建可加载指定镜头；流程另由 tour.cjs 完整跑通。
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true })
  const errors = []
  try {
    const dir = '../spots'
    fs.mkdirSync(dir, { recursive: true })
    const p = await b.newPage({ viewport: { width: 1536, height: 864 } })
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(-400))
    })
    await p.goto(pathToFileURL('../trial.html').href)
    await p.locator('[data-do=start]').click()
    await p.locator('[data-do=normal]').click()
    await p.waitForFunction(() => probe().playing)
    await p.evaluate(() => {
      const { w, drive, g } = probe()
      drive(true)
      w.setQuality('high')
      const data = structuredClone(g.saved)
      window.locationAt = (stage, x, d, flags = {}, yaw = 0) => {
        const { gameFrom, hud } = probe()
        gameFrom({ ...data, x, d, stage, flags: { ...flags } })
        const { g } = probe()
        g.camYaw = g.yaw = yaw
        hud.talk = hud.zone = 0
        w.draw(g, 1 / 60)
        hud.draw(g, w, 1 / 60)
        return g
      }
      window.playFor = (n, renderStep = 6) => {
        const { g, w, hud, simulate } = probe()
        for (let i = 1; i <= n; i++) {
          if (!w.moment.active) simulate(1 / 60)
          if (i % renderStep === 0 || i === n) {
            const h = (((i - 1) % renderStep) + 1) / 60
            w.draw(g, h)
            hud.draw(g, w, h)
          }
        }
        const v = g.pos
        return [g.action, g.d.toFixed(2), v.x.toFixed(2), g.scene?.id, g.lesson?.item.key, g.activeGate]
      }
    })
    const snap = async (label, arrive, n = 32) => {
      await p.evaluate(arrive)
      const r = await p.evaluate((n) => playFor(n), n)
      console.log(label, r.join(' '))
      await p.screenshot({ path: dir + '/' + label + '.jpg', quality: 94 })
    }
    const mode = process.argv[2] || ''
    if (!mode || mode === 'props') {
      await snap('bridge', () => {
        locationAt(0, 0, 0)
      })
      await snap('water', () => {
        locationAt(3, -11, 158)
      })
      await snap('boat', () => {
        locationAt(2, 14, 87, { east1: true })
      })
      await snap('water2', () => {
        locationAt(3, 0, 165, { head1: true, bridge: true })
      })
      await snap('target', () => {
        locationAt(4, -10.4, 192, { bridge: true })
      })
      await snap('lesson', () => {
        probe().g.input('use')
      })
      await snap(
        'fire',
        () => {
          locationAt(4, 10.4, 192, { bridge: true }).input('use')
        },
        159
      )
      await snap(
        'armor',
        () => {
          locationAt(4, 10.9, 218, { bridge: true, apprentice: true }).input('use')
        },
        116
      )
      await snap(
        'escort',
        () => {
          locationAt(7, 0, 347.3, { rescue: true, smith: true }).input('use')
        },
        375
      )
      await snap('escort-top', () => {}, 126)
      await snap(
        'brake',
        () => {
          probe().pressed.add('KeyS')
        },
        82
      )
      await snap(
        'lift',
        () => {
          probe().pressed.clear()
        },
        440
      )
    }
    if (!mode || mode === 'chase') {
      await snap(
        'chase',
        () => {
          locationAt(5, 0, 251, { smith: true, rush: true })
          probe().pressed.add('KeyW')
          probe().pressed.add('ShiftLeft')
        },
        82
      )
      await snap('fall', () => {}, 35)
      await snap('land', () => {}, 17)
      await snap(
        'after',
        () => {
          probe().pressed.clear()
        },
        96
      )
    }
    if (!mode || mode === 'boss') {
      await snap(
        'guardian',
        () => {
          probe().gameFrom(probe().g.saved, true)
        },
        145
      )
      await snap(
        'close',
        () => {
          probe().pressed.add('KeyW')
        },
        65
      )
      await snap(
        'circle',
        () => {
          probe().pressed.delete('KeyW')
          probe().pressed.add('KeyA')
        },
        42
      )
      await snap(
        'r',
        () => {
          probe().pressed.clear()
          probe().g.input('ult')
        },
        38
      )
    }
    if (errors.length) throw Error(errors.join('\n'))
  } finally {
    await b.close()
  }
})()
